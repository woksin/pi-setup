import { basename, resolve } from 'node:path';
import { executable } from './publish-guard.ts';
import { argsOf, expandedCommands } from '../extensions/wait-guard.ts';
import { assessManagedTrainLane, ghArguments, ghOptionValues, type Context } from './lane-policy.ts';
import { apiTarget, parseCli, type PublishRequest } from './publish-request.ts';
import { decideTrainPrAuthority, standaloneTrainDenial, type TrainPrApproval, type TrainPrCreate, type TrainPrDenial } from './train-pr-authority.ts';
import type { nativeGuardGit } from './train-guard.ts';

type Git = typeof nativeGuardGit;
const dynamic = (value: string) => /[$`*?{}<>\n]/.test(value);
type ManagedCode = TrainPrDenial | 'train-lane-required' | 'train-use-native-publish' | 'train-use-typed-create';
export type ManagedDecision = { kind: 'not-managed' } | TrainPrApproval | { kind: 'deny'; reason: ManagedCode };
const legacy = { kind: 'not-managed' } as const;
const managedDeny = (reason: ManagedCode) => ({ kind: 'deny', reason }) as const;
export const managedTrainNotice = (reason: ManagedCode) => `${reason}: hand off to the registered train owner; use native publish with typed pr-create.`;

function apiDestination(endpoint: string, host: string) {
  let path: string;
  try {
    if (/^https?:\/\//i.test(endpoint)) {
      const url = new URL(endpoint);
      host = url.hostname === 'api.github.com' ? 'github.com' : url.hostname;
      endpoint = url.pathname;
    }
    ({ path } = apiTarget(endpoint));
  } catch { return; }
  const pulls = /^repos\/([\w.-]+\/[\w.-]+)\/pulls$/.exec(path);
  if (pulls) return { route: 'pulls', target: { host, slug: pulls[1] } } as const;
  if (/^repos\/(?:\{repo\}|\{owner\}\/\{repo\})\/pulls$/.test(path)) return { route: 'pulls', target: undefined } as const;
  if (path === 'graphql') return { route: 'graphql', target: undefined } as const;
}

/** Checks only creation-capable requests; other standalone kinds still use the existing scanner. */
export function standalonePublicationCheck(request: PublishRequest, cwd: string) {
  if (request.kind === 'pr-create') {
    const target = { host: request.host ?? 'github.com', slug: request.repo };
    return () => standaloneTrainDenial({ cwd, target });
  }
  if (request.kind === 'api') {
    const destination = apiDestination(request.endpoint, request.host ?? 'github.com');
    if (destination && (request.method === 'POST' || destination.route === 'graphql')) {
      return () => standaloneTrainDenial({ cwd, target: destination.target });
    }
  }
}

async function alternativeCreate(cwd: string, target?: TrainPrCreate['target'], git?: Git): Promise<ManagedDecision> {
  // No actor/HEAD can be proven for REST or GraphQL; do not inspect a payload for authority.
  const scope = await decideTrainPrAuthority({ cwd, target }, git);
  if (scope.kind === 'not-managed') return legacy;
  return managedDeny(scope.kind === 'deny' && scope.reason === 'train-policy-unavailable' ? scope.reason : 'train-use-typed-create');
}

export async function managedPublication(request: PublishRequest, actor: Context, git?: Git): Promise<ManagedDecision> {
  if (request.kind === 'api') {
    const destination = apiDestination(request.endpoint, request.host ?? 'github.com');
    return destination && (request.method === 'POST' || destination.route === 'graphql') ? alternativeCreate(actor.cwd, destination.target, git) : legacy;
  }
  if (request.kind !== 'pr-create') return legacy;
  const verdict = await decideTrainPrAuthority({ cwd: actor.cwd, session: actor.session,
    target: { host: request.host ?? 'github.com', slug: request.repo }, head: request.head }, git);
  if (verdict.kind !== 'allow') return verdict;
  return assessManagedTrainLane(request, actor, verdict)
    ? verdict : managedDeny('train-lane-required');
}

function shellTarget(value: string | undefined, host: string): TrainPrCreate['target'] {
  if (!value) return;
  const explicit = /^(?:https:\/\/)?([^/]+)\/([\w.-]+\/[\w.-]+)\/?$/i.exec(value);
  if (explicit) return { host: explicit[1], slug: explicit[2] };
  return /^[\w.-]+\/[\w.-]+$/.test(value) ? { host, slug: value } : undefined;
}

function shellApiCreate(args: string[], host: string) {
  if (isHelp(args)) return;
  const method = ghOptionValues(args, '--method', '-X');
  if (method.length === 1 && method[0].toUpperCase() === 'GET') return;
  // The endpoint is a CLI operand; looking for the exact endpoint shape also catches leading flags.
  const destinations = args.map(word => apiDestination(word, host)).filter(value => value !== undefined);
  const implicitPost = args.some(word => /^(?:-[fF]|--(?:raw-field|field|input)(?:=|$))/.test(word));
  return destinations.filter(value => value.route === 'graphql' || method.some(value => /^post$/i.test(value)) || !method.length && implicitPost);
}

function phasePayload(words: string[]): string[] {
  const phase = argsOf(words, 'pi-phase');
  const split = phase?.indexOf('--') ?? -1;
  return phase?.[0] === 'run' && split > 0 ? phase.slice(split + 1) : words;
}

function isHelp(words: string[]): boolean {
  return words.some(word => word === '--help' || word === '-h');
}
const assigned = (prefix: string[], key: string) => prefix.filter(word => word.startsWith(`${key}=`)).map(word => word.slice(key.length + 1));

function apiTargets(args: string[], hosts: string[], repos: (string | undefined)[]): TrainPrCreate['target'][] {
  const apiHosts = new Set([...hosts, ...ghOptionValues(args, '--hostname', '--hostname')]);
  return [...apiHosts].flatMap(host => (shellApiCreate(args, host) ?? []).flatMap(({ target }) =>
    target ? [target] : [...repos.map(repo => shellTarget(repo, host)), undefined]));
}

async function shellGhCreate(gh: string[], prefix: string[], actor: Context, env: NodeJS.ProcessEnv, git?: Git): Promise<ManagedDecision> {
  const [family, verb, ...tail] = ghArguments(gh);
  const hosts = [env.GH_HOST || 'github.com', ...assigned(prefix, 'GH_HOST')];
  const repos = [env.GH_REPO, ...assigned(prefix, 'GH_REPO')];
  if (family === 'api') {
    const args = verb === undefined ? tail : [verb, ...tail];
    for (const target of apiTargets(args, hosts, repos)) {
      const verdict = await alternativeCreate(actor.cwd, target, git);
      if (verdict.kind !== 'not-managed') return verdict;
    }
    return legacy;
  }
  if (family !== 'pr' || !['create', 'new'].includes(verb) || isHelp(tail)) return legacy;
  const named = [...ghOptionValues(tail, '--repo', '-R'), ...repos];
  const heads = ghOptionValues(tail, '--head', '-H');
  for (const target of hosts.flatMap(host => named.map(repo => shellTarget(repo, host)))) {
    const verdict = await decideTrainPrAuthority({ cwd: actor.cwd, target, session: actor.session, head: heads.length === 1 ? heads[0] : undefined }, git);
    if (verdict.kind !== 'not-managed') return routeToNative(verdict);
  }
  return legacy;
}

const routeToNative = (verdict: ManagedDecision) => verdict.kind === 'allow' ? managedDeny('train-use-native-publish') : verdict;
function invocationDirectory(prefix: string[], cwd: string): string {
  const envIndex = prefix.findIndex(word => basename(word) === 'env');
  if (envIndex < 0) return cwd;
  const dirs = ghOptionValues(prefix.slice(envIndex + 1), '--chdir', '-C');
  return dirs.length === 1 && !dynamic(dirs[0]) ? resolve(cwd, dirs[0]) : cwd;
}
async function shellCliCreate(cli: string[], actor: Context, git?: Git): Promise<ManagedDecision> {
  let request;
  try { request = parseCli(cli); } catch { return legacy; } // Invalid CLI args cannot send.
  if (request.kind === 'help') return legacy;
  return routeToNative(await managedPublication(request, actor, git));
}
async function shellCreateScope(words: string[], actor: Context, env: NodeJS.ProcessEnv, git?: Git): Promise<ManagedDecision> {
  const invocation = executable(phasePayload(executable(words).words)).words;
  const args = argsOf(invocation, 'pi-publish') ?? argsOf(invocation, 'gh');
  if (!args) return legacy;
  const prefix = words.slice(0, words.length - args.length - 1);
  const scoped = { ...actor, cwd: invocationDirectory(prefix, actor.cwd) };
  return basename(invocation[0]) === 'pi-publish' ? shellCliCreate(args, scoped, git) : shellGhCreate(args, prefix, scoped, env, git);
}

function recordSelectors(words: string[], env: NodeJS.ProcessEnv) {
  for (const assignment of argsOf(words, 'export') ?? (words.every(word => /^\w+=/.test(word)) ? words : [])) {
    const match = /^(GH_HOST|GH_REPO)=(.*)$/.exec(assignment);
    if (match) env[match[1]] = match[2];
  }
}
function literalDirectory(words: string[], cwd: string): string | undefined {
  const cd = argsOf(words, 'cd')?.filter(word => !['-L', '-P', '--'].includes(word));
  if (cd?.length !== 1) return;
  const [dir] = cd;
  if (dynamic(dir) || dir === '-' || /^~[^/]/.test(dir)) return;
  return resolve(cwd, dir.replace(/^~(?=\/|$)/, process.env.HOME ?? '~'));
}

/** Shell hooks do not own (and jobs can defer) the actual send. Route managed creation to native publish. */
export async function managedShellPublication(command: string, actor: Context, git?: Git): Promise<ManagedDecision> {
  if (!/\b(?:gh|pi-publish)\b/.test(command)) return legacy;
  const directories = new Set([actor.cwd]);
  const env = { GH_HOST: process.env.GH_HOST, GH_REPO: process.env.GH_REPO };
  let cwd = actor.cwd;
  for (const words of expandedCommands(command.replace(/\\\r?\n/g, ''), 0, true)) {
    recordSelectors(words, env);
    const changed = literalDirectory(words, cwd);
    if (changed) {
      cwd = changed;
      directories.add(cwd);
      continue;
    }
    // A failed cd or a subprocess may leave the original directory in effect.
    for (const dir of directories) {
      const verdict = await shellCreateScope(words, { ...actor, cwd: dir }, env, git);
      if (verdict.kind !== 'not-managed') return verdict;
    }
  }
  return legacy;
}
