import { basename } from 'node:path';
import { tokenizeShell } from './issue-work.ts';
import { listManifests, normalizeRepo, repoKey } from './train-manifest.mjs';
import { scanRepository } from './train-concurrency.mjs';
import { nativeGuardGit, changedDirectory, commandTokens } from './train-guard.ts';
import { API_REPO_HINT, InvalidRequest, parseCli, toGhPlan, validateRequest } from './publish-request.ts';

type Git = typeof nativeGuardGit;
type Decision = { block?: string; warn?: string; log?: string };
type Segment = { tokens: string[]; cwd: string; git: Git; exception: boolean; exceptionName: string };
const dynamic = (value: string) => /[$`*?{}<>\n]/.test(value);
const unparsed = (error: unknown, publication = false) => publication
  ? `Candidate guard: unparsed publication, allowed (${(error as Error).message})`
  : `Candidate guard: unparsed, allowed (${(error as Error).message})`;
const prCreate = (tokens: string[]) => basename(tokens[0] ?? '') === 'gh' && tokens[1] === 'pr' && ['create', 'new'].includes(tokens[2] ?? '');
const valueFlags = new Set(['-a', '--assignee', '-B', '--base', '-b', '--body', '-F', '--body-file',
  '-H', '--head', '-l', '--label', '-m', '--milestone', '-p', '--project', '-R', '--repo',
  '--recover', '-r', '--reviewer', '-T', '--template', '-t', '--title']);

function segments(command: string, cwd: string, git: Git) {
  const result: Segment[] = [];
  for (const raw of tokenizeShell(command)) {
    const segment = commandTokens({ tokens: raw, cwd, git });
    if (segment.tokens[0] === 'cd') { cwd = changedDirectory(segment); continue; }
    const prefix = raw.slice(0, raw.length - segment.tokens.length);
    const exceptionName = prefix.filter(t => t.startsWith('PI_CANDIDATE_EXCEPTION=')).at(-1)?.split('=')[1] ?? '';
    result.push({ ...segment, exceptionName, exception: ['major', 'urgent-fix'].includes(exceptionName) });
  }
  return result;
}

function validate(segment: Segment) {
  if (!segment.cwd || dynamic(segment.cwd)) throw new Error('dynamic shell syntax or unresolved working directory');
}

function followingValue(tokens: string[], index: number) {
  const value = tokens[index + 1];
  if (!value || value.startsWith('-')) throw new Error(`missing ${tokens[index]} value`);
  return value;
}

function optionValue(tokens: string[], index: number, names: { short: string; long: string }) {
  const token = tokens[index];
  if ([names.short, names.long].includes(token)) return followingValue(tokens, index);
  if (token.startsWith(`${names.long}=`)) return token.slice(names.long.length + 1);
  if (token.startsWith(names.short) && token.length > names.short.length) return token.slice(names.short.length);
}

function option(tokens: string[], short: string, long: string) {
  for (let i = 3; i < tokens.length; i++) {
    const value = optionValue(tokens, i, { short, long });
    if (value !== undefined) return value;
    if (valueFlags.has(tokens[i])) i++;
  }
}

function decisionInput(value: string) {
  if (dynamic(value)) throw new Error('dynamic shell syntax in repository or head');
  return value;
}

/**
 * Only explicit `HOST/OWNER/REPO` and `https://HOST/...` name a non-github.com host; the key is then
 * host-qualified and never equals a github.com train manifest repo. scp-style and ssh:// remotes may be
 * SSH aliases for github.com, so they keep the plain owner/repo key.
 */
const HOSTED_REMOTE = /^(?:https:\/\/(?:[^/@\s]+@)?)?([A-Za-z0-9.-]+\.[A-Za-z0-9-]+)(?::\d+)?\/([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/;

function explicitHostForm(remote: string) {
  return remote.startsWith('https://') || /^[^/]+\/[^/]+\/[^/]+$/.test(remote);
}

function enterpriseHost(remote: string) {
  const hosted = explicitHostForm(remote) ? HOSTED_REMOTE.exec(remote) : null;
  const host = hosted?.[1].toLowerCase();
  // gh resolves *.github.com to github.com, so those keep the plain github.com key.
  return host && host !== 'github.com' && !host.endsWith('.github.com') ? { host, path: hosted![2] } : undefined;
}

function repositoryKey(remote: string) {
  const hosted = enterpriseHost(remote);
  if (hosted) return `${hosted.host}/${repoKey(`https://github.com/${hosted.path}`)}`;
  return repoKey(/^[\w.-]+\/[\w.-]+$/.test(remote) ? `https://github.com/${remote}` : remote);
}

function identity(segment: Segment) {
  validate(segment);
  const { tokens, cwd, git } = segment;
  const remote = decisionInput(option(tokens, '-R', '--repo') ?? git(cwd, ['remote', 'get-url', 'origin']).trim());
  const repo = repositoryKey(remote);
  const head = decisionInput(option(tokens, '-H', '--head') ?? git(cwd, ['symbolic-ref', '--quiet', '--short', 'HEAD']).trim()).trim().replace(/^[^:]+:/, '');
  if (!head) throw new Error('unresolved branch');
  return { repo, head };
}

async function repositoryScan(segment: Segment, manifests: any[]) {
  const git = async (cwd: string, args: string[]) => ({ status: 0, stdout: segment.git(cwd, args) });
  return scanRepository({ git, cwd: segment.cwd, manifests });
}

function concurrentNotice(scan: any) {
  const pending = scan.worktrees.filter((w: any) => ['pending', 'redeliver'].includes(w.role));
  if (pending.length < 2) return;
  return `${pending.length} worktrees in ${scan.repo} hold unshipped work (${pending.map((w: any) => w.branch).join(', ')}). Converge them into one candidate (\`pi-train concurrency\`) instead of separate PRs.`;
}

async function concurrencyDecision(segment: Segment, manifests: any[], repo: string): Promise<Decision> {
  try {
    const origin = repositoryKey(segment.git(segment.cwd, ['remote', 'get-url', 'origin']).trim());
    if (origin !== repo) return {};
    const warn = concurrentNotice(await repositoryScan(segment, manifests));
    return warn ? { warn } : {};
  } catch { return {}; }
}

function refusal(repo: string, train: string, head: string) {
  return `PR refused: ${repo} has open candidate ${train}. Deliver this branch with \`pi-train fold ${head}\`; the candidate ships as one PR (\`pi-train ship\`). Named exceptions: prefix \`PI_CANDIDATE_EXCEPTION=major\` or \`=urgent-fix\` and give the reason in your report.`;
}

function unreadableDecision(segment: Segment, context: { repo: string; head: string; orchestrated: boolean }, error: unknown): Decision {
  const { repo, head, orchestrated } = context;
  if (segment.exception) return { log: `exception ${segment.exceptionName} for ${head} (manifests unreadable)` };
  const reason = `Candidate guard: ${repo} manifests unreadable (${(error as Error).message}); repair or remove the unreadable file or storage path before creating a PR.`;
  return orchestrated ? { warn: reason } : { block: reason };
}

function openCandidates(manifests: Awaited<ReturnType<typeof listManifests>>, repo: string) {
  return manifests.map(entry => entry.manifest).filter(m => normalizeRepo(m.repo) === normalizeRepo(repo) && m.state === 'open');
}

async function decidePR(segment: Segment, env: NodeJS.ProcessEnv, orchestrated: boolean): Promise<Decision> {
  const { repo, head } = identity(segment);
  let manifests;
  try { manifests = await listManifests(env, repo); }
  catch (error) { return unreadableDecision(segment, { repo, head, orchestrated }, error); }
  const trains = openCandidates(manifests, repo);
  if (trains.some(train => train.train === head)) return {};
  if (trains.length) {
    if (segment.exception) return { log: `exception ${segment.exceptionName} for ${head}` };
    const reason = orchestrated
      ? `Candidate notice: ${repo} has open candidate ${trains[0].train}; this PR was created anyway (warn-only). Deliver further work with \`pi-train fold ${head}\`; the candidate ships as one PR (\`pi-train ship\`).`
      : refusal(repo, trains[0].train, head);
    return orchestrated ? { warn: reason } : { block: reason };
  }
  return concurrencyDecision(segment, manifests, repo);
}

function publicationSegment(segment: Segment): Segment {
  if (basename(segment.tokens[0] ?? '') !== 'pi-publish') return segment;
  const request = parseCli(segment.tokens.slice(1));
  const tokens = request.kind === 'help' ? [] : ['gh', ...toGhPlan(request).authority.ghArgs];
  return { ...segment, tokens };
}

export interface PublicationDecisionContext { cwd: string; env?: NodeJS.ProcessEnv; git?: Git; orchestrated?: boolean }
/** Trusted process env supplies named exceptions; request fields cannot supply them. */
export async function publicationDecision(value: unknown, context: PublicationDecisionContext): Promise<Decision> {
  let request;
  try { request = validateRequest(value); }
  catch (error) {
    const detail = error instanceof InvalidRequest && error.detail === API_REPO_HINT ? API_REPO_HINT : 'invalid publication request.';
    return { block: `Candidate guard: ${detail}` };
  }
  if (request.kind !== 'pr-create') return {};
  const env = context.env ?? process.env, exceptionName = env.PI_CANDIDATE_EXCEPTION ?? '';
  const segment: Segment = { tokens: ['gh', ...toGhPlan(request).authority.ghArgs], cwd: context.cwd,
    git: context.git ?? nativeGuardGit, exceptionName, exception: ['major', 'urgent-fix'].includes(exceptionName) };
  try { return await decidePR(segment, env, context.orchestrated ?? false); }
  catch (error) { return { warn: unparsed(error, true) }; }
}

export async function prCreateDecision(command: string, cwd: string, env = process.env, git: Git = nativeGuardGit, orchestrated = false): Promise<Decision> {
  let publication = false;
  try {
    const result: Decision = {};
    const commands = segments(command, cwd, git);
    publication = commands.some(segment => basename(segment.tokens[0] ?? '') === 'pi-publish');
    for (const segment of commands.map(publicationSegment).filter(s => prCreate(s.tokens))) {
      const decision = await decidePR(segment, env, orchestrated);
      if (decision.block) return decision;
      Object.assign(result, decision);
    }
    return result;
  } catch (error) { return { warn: unparsed(error, publication) }; }
}

function gateRun(tokens: string[]) {
  return basename(tokens[0] ?? '') === 'pi-phase' && tokens[1] === 'run'
    && tokens.some((token, i) => token === '--kind' && ['build', 'test'].includes(tokens[i + 1]) || /^--kind=(build|test)$/.test(token))
    && /release-check|ci-local|tier[ -]?1|full|gate/i.test(tokens.join(' '));
}

function candidateGateNotice(scan: any, entry: any, segment: Segment) {
  const branch = entry?.branch ?? segment.git(segment.cwd, ['symbolic-ref', '--quiet', '--short', 'HEAD']).trim();
  const delivery = entry?.role === 'delivered' ? `branch ${branch} is already delivered; run targeted checks here and redeliver changes with` : 'run targeted checks here and deliver with';
  return `This repository has open candidate ${scan.trains[0].train}: ${delivery} \`pi-train fold ${branch}\`; Tier 1 runs once on the candidate. Proceeding.`;
}

async function gateNotice(segment: Segment, env: NodeJS.ProcessEnv) {
  validate(segment);
  if (segment.exception) return;
  const repo = repoKey(segment.git(segment.cwd, ['remote', 'get-url', 'origin']).trim());
  let manifests;
  try { manifests = await listManifests(env, repo); }
  catch (error) { return `Candidate notice: ${repo} manifests unreadable (${(error as Error).message}); repair or remove the unreadable file or storage path. Proceeding.`; }
  const scan = await repositoryScan(segment, manifests);
  const entry = scan.worktrees.find(w => w.path === segment.cwd);
  if (entry?.role === 'train') return;
  if (scan.trains.length) return candidateGateNotice(scan, entry, segment);
  const notice = concurrentNotice(scan);
  return notice ? `${notice} Proceeding.` : undefined;
}

export async function gateRunNotice(command: string, cwd: string, env = process.env, git: Git = nativeGuardGit): Promise<string | undefined> {
  try {
    for (const segment of segments(command, cwd, git).filter(s => gateRun(s.tokens))) {
      const notice = await gateNotice(segment, env);
      if (notice) return notice;
    }
  } catch (error) { return unparsed(error); }
}
