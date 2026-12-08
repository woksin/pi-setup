import { TrainError } from './train-gh.mjs';
import { normalizeRepo } from './train-manifest.mjs';
import { gateComponentsFor, validateComponentList } from './train-ship-check.mjs';

const refusal = (message, code) => new TrainError(`path-scoped Tier 1: ${message}`, code);

function plainObject(value) {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function compileSingleSegment(segment) {
  return segment.replace(/[.*+?^${}()|[\]\\]/g, char => {
    if (char === '*') return '[^/]*';
    if (char === '?') return '[^/]';
    return `\\${char}`;
  });
}

function compileSegment(segment, last) {
  if (segment === '**') return last ? '[^/]+(?:/[^/]+)*' : '(?:[^/]+/)*';
  return compileSingleSegment(segment) + (last ? '' : '/');
}

function validSegment(segment) {
  if (!segment || segment === '.' || segment === '..') return false;
  return segment === '**' || !segment.includes('**');
}

export function compilePathPattern(pattern) {
  const invalid = () => refusal(`invalid path pattern ${JSON.stringify(pattern)}`);
  if (typeof pattern !== 'string' || /[\\\p{Cc}\[\]{}!]/u.test(pattern) || !/[^/*?]/.test(pattern)) throw invalid();
  const segments = pattern.split('/');
  if (!segments.every(validSegment)) throw invalid();
  return new RegExp(`^${segments.map((segment, index) => compileSegment(segment, index === segments.length - 1)).join('')}$`, 'u');
}

function validatePaths(paths, repo, id, owners) {
  if (!Array.isArray(paths) || !paths.length) throw refusal(`path policy ${id} for ${repo} must contain a nonempty paths array`);
  for (const pattern of paths) {
    compilePathPattern(pattern);
    const owner = owners.get(pattern);
    if (owner !== undefined && owner !== id) throw refusal(`path pattern ${JSON.stringify(pattern)} belongs to more than one policy for ${repo}`);
    owners.set(pattern, id);
  }
}

function validatePolicy(policy, repo, ids, owners) {
  if (!plainObject(policy) || Object.keys(policy).some(key => !['id', 'paths', 'components'].includes(key))) {
    throw refusal(`invalid path policy for ${repo}; expected only id, paths and components`);
  }
  const { id, paths, components } = policy;
  if (typeof id !== 'string' || !/^[\w.-]+$/.test(id) || ids.has(id)) throw refusal(`path policy ids must be unique and use only letters, digits, _, . and - for ${repo}`);
  ids.add(id);
  validatePaths(paths, repo, id, owners);
  try { validateComponentList(components); }
  catch (error) { throw refusal(`path policy ${id} for ${repo}: ${error.message}`); }
}

function validateRepoPolicies(repo, policies) {
  if (!Array.isArray(policies) || !policies.length) throw refusal(`gatePathPolicies for ${repo} must be a nonempty array`);
  const ids = new Set(), owners = new Map();
  for (const policy of policies) validatePolicy(policy, repo, ids, owners);
}

export function validatePathPolicies(config) {
  const { gatePathPolicies } = config;
  if (gatePathPolicies === undefined) return;
  if (!plainObject(gatePathPolicies)) throw refusal('gatePathPolicies must map repositories to policy arrays');
  const repos = new Set();
  for (const [repo, policies] of Object.entries(gatePathPolicies)) {
    const key = normalizeRepo(repo);
    if (repos.has(key)) throw refusal(`duplicate gatePathPolicies repository ${repo}`);
    repos.add(key);
    validateRepoPolicies(repo, policies);
  }
}

export function pathPoliciesFor(config, repo) {
  const key = normalizeRepo(repo);
  return Object.entries(config.gatePathPolicies ?? {}).find(([name]) => normalizeRepo(name) === key)?.[1];
}

async function verifiedBase(api, { base, head, worktree }) {
  const ref = `refs/remotes/${base.ref}`;
  const result = await api.git(worktree, ['rev-parse', '--verify', `${ref}^{commit}`], { allowFailure: true });
  const sha = result.status === 0 ? result.stdout.trim() : '';
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(sha)) throw refusal(`cannot resolve base ${ref} to a commit`, 2);
  const ancestor = await api.git(worktree, ['merge-base', '--is-ancestor', sha, head], { allowFailure: true });
  if (ancestor.status === 1) throw refusal('base is not an ancestor; run `pi-train sync-base`');
  if (ancestor.status !== 0) throw refusal(`cannot verify base ancestry for ${ref}`, 2);
  return sha;
}

async function changedPaths(api, { head, worktree }, baseSha) {
  const result = await api.git(worktree, ['diff', '--name-only', '--no-renames', '--no-relative', '--ignore-submodules=none', '-z', baseSha, head, '--'], { allowFailure: true });
  if (result.status !== 0) throw refusal('cannot compute train diff', 2);
  if (!result.stdout) return [];
  const paths = result.stdout.split('\0');
  // Git paths need not be UTF-8; a replacement character could hide different bytes.
  if (paths.pop() !== '' || paths.some(path => !path || path.startsWith('/') || path.includes('\uFFFD'))) {
    throw refusal('unreadable train diff', 2);
  }
  return paths;
}

function matchingPolicy(policies, path) {
  const matches = policies.filter(({ patterns }) => patterns.some(pattern => pattern.test(path)));
  if (matches.length > 1) throw refusal(`ambiguous path ${JSON.stringify(path)} matches policies ${matches.map(({ id }) => id).join(', ')}`);
  return matches[0];
}

function repositoryWidePolicy(config, repo, reason) {
  const components = gateComponentsFor(config, repo);
  if (!components) {
    throw refusal(`no repository-wide gateComponents for ${repo} and the train diff is not wholly within one path policy (${reason}); --allow-unconfigured-gate does not apply when path policies are configured`);
  }
  return { source: `repository-wide (${reason})`, components };
}

export async function selectGatePolicy(api, manifest, config) {
  validatePathPolicies(config);
  const { repo } = manifest;
  const policies = pathPoliciesFor(config, repo);
  if (!policies) return undefined;

  const baseSha = await verifiedBase(api, manifest);
  const paths = await changedPaths(api, manifest, baseSha);
  const compiled = policies.map(policy => ({ ...policy, patterns: policy.paths.map(compilePathPattern) }));
  const matches = new Set(paths.map(path => matchingPolicy(compiled, path)));
  const [policy] = matches;
  if (matches.size === 1 && policy) return { source: `path policy ${policy.id}`, components: policy.components };
  const reason = !paths.length ? 'empty diff' : matches.has(undefined) ? 'paths outside path policies' : 'paths span path policies';
  return repositoryWidePolicy(config, repo, reason);
}
