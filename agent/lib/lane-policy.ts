import { execFileSync } from "node:child_process";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import { orchLog } from "./orchestration.ts";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { argsOf, expandedCommands } from "../extensions/wait-guard.ts";
import { isGuardOff } from "./guards.ts";
import { parseCli, toGhPlan, validateRequest, type PublishRequest } from "./publish-request.ts";

export const ACTIONS = ["push", "pr-create", "pr-merge", "issue-write", "pr-comment"] as const;
export type Action = typeof ACTIONS[number];
export interface Binding { session: string; lane: string; branch: string; actions: Action[] }
export interface Grant {
	session: string; action: Action; target: string; expires: number; revision: number;
	id?: string; kind?: "urgent-fix" | "major"; issuedAt?: number; reason?: string; by?: string;
}
export interface Acknowledgement { session: string; common: string; revision: number }
export interface Repository {
	common: string;
	slug: string;
	coordinator: string;
	/** Absent is legacy; an empty record is enrolled but has no candidate yet. */
	trainDelivery?: { candidate?: string };
	bindings: Binding[];
	writers: { session: string; branch: string; actions: Action[] }[];
	grants: Grant[];
}
export interface Policy { version: 1; revision: number; acknowledgements: Acknowledgement[]; repositories: Repository[]; forbidden: string[] }
export interface Identity { common: string; root: string; branch: string }
export interface Context { cwd: string; session: string; name?: string }
export type Loaded = { policy: Policy; error?: undefined } | { policy?: undefined; error: string };
export const policyPath = (home = homedir()) => join(home, ".pi/agent/lane-policy/policy.json");
export const emptyPolicy = (): Policy => ({ version: 1, revision: 0, acknowledgements: [], repositories: [], forbidden: [] });
const object = (x: unknown): x is Record<string, any> => !!x && typeof x === "object" && !Array.isArray(x);
const text = (x: unknown): x is string => typeof x === "string" && x.length > 0 && !/[\x00-\x1f]/.test(x);
const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every(text);
const actions = (x: unknown): x is Action[] => strings(x) && x.every(a => ACTIONS.includes(a as Action));
const unique = (xs: string[]) => new Set(xs).size === xs.length;
const exceptionFields = ["id", "kind", "issuedAt", "reason", "by"];
const nonblank = (value: unknown): value is string => text(value) && !!value.trim() && !/[\x7f-\x9f]/.test(value);
const exceptionReason = (value: unknown): value is string => nonblank(value) && value.length <= 200;
function exceptionBranch(branch: string): boolean {
	if (!/^[\w][\w./-]*$/.test(branch) || branch.startsWith("refs/") || branch === "HEAD" || branch.includes("..")) return false;
	return branch.split("/").every(part => !!part && !part.startsWith(".") && !part.endsWith(".") && !part.endsWith(".lock"));
}
export function isTrainDeliveryBranch(branch: unknown): branch is string {
	return nonblank(branch) && exceptionBranch(branch) && !protectedBranch(branch);
}
function validateTrainDelivery(repo: Record<string, unknown>): void {
	if (!Object.hasOwn(repo, "trainDelivery")) return;
	const delivery = repo.trainDelivery;
	if (!object(delivery) || Object.keys(delivery).some(key => key !== "candidate")) throw new Error("invalid train delivery policy");
	if (Object.hasOwn(delivery, "candidate") && !isTrainDeliveryBranch(delivery.candidate)) throw new Error("invalid train delivery policy");
}
function validateException(g: Grant): void {
	if (!exceptionFields.some(key => Object.hasOwn(g, key))) return;
	if (!text(g.id) || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(g.id)) throw new Error("invalid exception id");
	if (!["urgent-fix", "major"].includes(g.kind!) || !exceptionReason(g.reason) || !nonblank(g.by)) throw new Error("invalid exception metadata");
	if (!["push", "pr-create"].includes(g.action) || !exceptionBranch(g.target) || protectedBranch(g.target)) throw new Error("invalid exception action/branch");
	if (!Number.isSafeInteger(g.issuedAt) || g.issuedAt! <= 0) throw new Error("invalid exception issue time");
	if (g.expires <= g.issuedAt! || g.expires - g.issuedAt! > 3600000) throw new Error("invalid exception window");
}
const exceptionIds = (policy: Policy): string[] => policy.repositories.flatMap(r => r.grants.filter(g => g.kind).map(g => g.id!));
export function validatePolicy(x: unknown): asserts x is Policy {
	if (!object(x) || x.version !== 1 || !Number.isSafeInteger(x.revision) || x.revision < 0 || !Array.isArray(x.acknowledgements) || !strings(x.forbidden) || !Array.isArray(x.repositories)) throw new Error("invalid policy schema");
	for (const ack of x.acknowledgements) if (!object(ack) || !text(ack.session) || !text(ack.common) || !Number.isSafeInteger(ack.revision) || ack.revision < 0 || ack.revision > x.revision) throw new Error("invalid acknowledgement");
	if (!unique(x.acknowledgements.map((a: Acknowledgement) => JSON.stringify([a.common, a.session])))) throw new Error("duplicate acknowledgement");
	for (const r of x.repositories) {
		if (!object(r) || !text(r.common) || !isAbsolute(r.common) || !text(r.slug) || !/^[\w.-]+\/[\w.-]+$/.test(r.slug) || !text(r.coordinator)
			|| !Array.isArray(r.bindings) || !Array.isArray(r.writers) || !Array.isArray(r.grants)) throw new Error("invalid repository policy");
		validateTrainDelivery(r);
		for (const b of r.bindings) if (!object(b) || !text(b.session) || !text(b.lane) || !text(b.branch) || !actions(b.actions)) throw new Error("invalid binding");
		for (const w of r.writers) if (!object(w) || !text(w.session) || !text(w.branch) || !actions(w.actions) || !r.bindings.some((b: Binding) => b.session === w.session && b.branch === w.branch && w.actions.every((a: Action) => b.actions.includes(a)))) throw new Error("invalid writer");
		for (const g of r.grants) if (!object(g) || !text(g.session) || !actions([g.action]) || !text(g.target) || !Number.isSafeInteger(g.expires) || g.expires <= 0 || !Number.isSafeInteger(g.revision) || g.revision < 1 || g.revision > x.revision || !r.bindings.some((b: Binding) => b.session === g.session && b.actions.includes(g.action))) throw new Error("invalid grant");
		if (!unique(r.bindings.map((b: Binding) => b.session)) || !unique(r.writers.map((w: any) => `${w.branch}:${w.actions.join(",")}`))) throw new Error("duplicate binding/writer");
		for (const a of ACTIONS) if (!unique(r.writers.filter((w: any) => w.actions.includes(a)).map((w: any) => w.branch))) throw new Error("multiple writers");
	}
	for (const r of x.repositories) for (const g of r.grants) validateException(g);
	if (!unique(exceptionIds(x as Policy))) throw new Error("duplicate exception id");
	if (!unique(x.repositories.map((r: Repository) => r.common)) || !unique(x.repositories.map((r: Repository) => r.slug.toLowerCase()))) throw new Error("duplicate repository");
}
export function loadPolicy(file = policyPath()): Loaded {
	try {
		const policy: unknown = JSON.parse(readFileSync(file, "utf8"));
		validatePolicy(policy);
		return { policy };
	} catch (error: any) {
		if (error.code === "ENOENT") return { policy: emptyPolicy() };
		return { error: "Lane policy unreadable or invalid; protected operations fail closed." };
	}
}
/** Immediate exclusive lock; never steal a lock based on age or PID. CAS after operator confirmation. */
export function savePolicy(policy: Policy, expected: string, file = policyPath()): void {
	validatePolicy(policy);
	mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
	const lock = openSync(`${file}.lock`, "wx", 0o600);
	let temp: string | undefined;
	try {
		const loaded = loadPolicy(file);
		if (loaded.error || JSON.stringify(loaded.policy) !== expected) throw new Error("Policy changed or became unreadable; inspect status and retry.");
		const previous = loaded.policy!;
		const authority = (p: Policy) => JSON.stringify({ ...p, acknowledgements: [] });
		if (policy.revision !== previous.revision + 1 && !(policy.revision === previous.revision && authority(policy) === authority(previous))) throw new Error("Authority changes require the next policy revision; only ACK updates may keep it unchanged.");
		temp = `${file}.${process.pid}.${Date.now()}.tmp`;
		const fd = openSync(temp, "wx", 0o600);
		try { writeFileSync(fd, `${JSON.stringify(policy, null, 2)}\n`); fsyncSync(fd); } finally { closeSync(fd); }
		renameSync(temp, file);
		temp = undefined;
		try {
			const directory = openSync(dirname(file), "r");
			try { fsyncSync(directory); } finally { closeSync(directory); }
		} catch (error: any) {
			// Some filesystems cannot fsync directories; the file itself was synced before rename.
			if (!["EINVAL", "ENOTSUP"].includes(error.code)) throw error;
		}
	} finally {
		if (temp) unlinkSync(temp);
		closeSync(lock);
		unlinkSync(`${file}.lock`);
	}
}
const GIT_TIMEOUT_MS = 5000;
function git(cwd: string, ...args: string[]): string {
	return gitBefore(performance.now() + GIT_TIMEOUT_MS, cwd, ...args);
}
function gitBefore(deadline: number, cwd: string, ...args: string[]): string {
	const timeout = Math.ceil(deadline - performance.now());
	if (timeout <= 0) throw Object.assign(new Error("git timed out"), { code: "ETIMEDOUT" });
	const output = execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", timeout, maxBuffer: 65536, stdio: ["ignore", "pipe", "ignore"] }).trim();
	if (performance.now() >= deadline) throw Object.assign(new Error("git timed out"), { code: "ETIMEDOUT" });
	return output;
}
function identityFailureReason(error: unknown): string {
	if (!object(error)) return "repository lookup failed";
	if (error.code === "ETIMEDOUT") return `git timed out after ${GIT_TIMEOUT_MS} ms`;
	if (typeof error.status === "number") return `git exited with status ${error.status}`;
	if (typeof error.code === "string") return `repository lookup failed (${error.code})`;
	return "repository lookup failed";
}
export function identity(cwd: string, onFailure?: (reason: string) => void): Identity | undefined {
	const deadline = performance.now() + GIT_TIMEOUT_MS;
	const query = (...args: string[]) => gitBefore(deadline, cwd, ...args);
	try {
		const common = realpathSync(resolve(cwd, query("rev-parse", "--git-common-dir")));
		const root = realpathSync(query("rev-parse", "--show-toplevel"));
		let branch = "";
		try { branch = query("symbolic-ref", "--quiet", "--short", "HEAD"); } catch (error) {
			if (object(error) && error.code === "ETIMEDOUT") throw error;
			/* detached HEAD has no branch authority */
		}
		if (performance.now() >= deadline) throw Object.assign(new Error("git timed out"), { code: "ETIMEDOUT" });
		return { common, root, branch };
	} catch (error) {
		onFailure?.(identityFailureReason(error));
		return undefined;
	}
}
function canonical(path: string): string {
	let at = resolve(path);
	const suffix: string[] = [];
	while (!existsSync(at) && dirname(at) !== at) { suffix.unshift(basename(at)); at = dirname(at); }
	try { return join(realpathSync(at), ...suffix); } catch { return resolve(path); }
}
const CRITICAL_SOURCES = ["guards.json", "lib/guards.ts", "extensions/guards.ts", "lib/lane-policy.ts", "extensions/lane-policy.ts",
	"lib/candidate-guard.ts", "lib/train-pr-authority.ts", "lib/train-publication.ts", "extensions/train-guard.ts", "lib/publisher.ts", "lib/publish-request.ts", "lib/publish-scan.ts",
	"lib/publish-guard.ts", "lib/shell-invocations.ts", "lib/secret-mask.ts", "extensions/publish.ts", "extensions/publish-guard.ts", "bin/pi-publish",
	"bin/pi-train", "lib/pi-train.mjs", "lib/train-ship.mjs",
	// publish-guard.ts imports its shell tokenizer from wait-guard, which loads guards.ts and orchestration.ts.
	"extensions/wait-guard.ts", "lib/orchestration.ts"];
function criticalPaths(): string[] {
	const agent = dirname(dirname(policyPath()));
	return CRITICAL_SOURCES.map(path => canonical(join(agent, path)));
}
/** Exact critical path, its lock/temp siblings (`<path>.*`), or a directory between the agent dir and it (rm/mv of lib/). Never `~`, `~/.pi` or `/`. */
function criticalTarget(candidate: string, target: string): boolean {
	if (candidate === target || candidate.startsWith(`${target}.`)) return true;
	const agent = canonical(dirname(dirname(policyPath())));
	return (candidate === agent || candidate.startsWith(`${agent}${sep}`)) && target.startsWith(`${candidate}${sep}`);
}
function criticalReference(path: string, cwd: string): boolean {
	const targets = [canonical(policyPath()), ...criticalPaths()];
	const meta = path.search(/[*?\[{$`]/);
	// Assignment/option values are inspected separately by authority(); they are not path prefixes.
	if (meta > 0 && !path.includes("=")) return targets.some(target => storeWord(path, cwd, target));
	const candidate = canonical(resolve(cwd, path.replace(/^~(?=\/)/, homedir())));
	return targets.some(target => criticalTarget(candidate, target));
}
export function policyFile(path: string, cwd: string): boolean {
	const candidate = canonical(resolve(cwd, path.replace(/^~(?=\/)/, homedir())));
	const dir = canonical(dirname(policyPath()));
	return candidate === dir || candidate.startsWith(`${dir}${sep}`) || criticalReference(path, cwd);
}
function scopedRepository(policy: Policy, ctx?: Context): Repository | undefined {
	const id = ctx && identity(ctx.cwd);
	return policy.repositories.find(r => r.common === id?.common) ?? policy.repositories.find(r => r.bindings.some(b => b.session === ctx?.session) || r.coordinator === ctx?.session);
}
function denial(policy: Policy, repo: Repository | undefined, ctx: Context | undefined, action: string, branch: string, reason: string): string {
	const writer = repo?.writers.find(w => w.branch === branch && w.actions.includes(action as Action)) ?? repo?.writers.find(w => w.actions.includes(action as Action));
	const lane = repo?.bindings.find(b => b.session === writer?.session)?.lane;
	const owner = writer ? `${lane ?? writer.session} (${writer.session}, branch ${writer.branch})` : `none assigned for ${action}; operator/coordinator ${repo?.coordinator ?? "unresolved"}`;
	return `Lane policy r${policy.revision}: ${reason} Requested ${action} on ${repo?.slug ?? "unresolved repo"}:${branch || "unknown branch"}; writer=${owner}. ${lane ? `send branch+SHA to ${lane}` : "Hand off branch+SHA to the train writer/operator"}.`;
}
export const setupWritersPath = () => join(dirname(policyPath()), "setup-writers.json");
/**
 * Standing setup writers are recognised by the user-set Pi session name (`/name PISETUP`), never by
 * model-writable env vars. The optional allow-list is itself an authority file; absent = ["PISETUP"],
 * unreadable/invalid = nobody (fail closed).
 */
export function isSetupWriter(ctx: Context | undefined, file = setupWritersPath()): boolean {
	if (!ctx?.name) return false;
	try {
		const names: unknown = JSON.parse(readFileSync(file, "utf8"));
		return strings(names) && names.includes(ctx.name);
	} catch (error: any) { return error.code === "ENOENT" && ctx.name === "PISETUP"; }
}
/** Operator policy store and critical installed enforcement: never writable by a setup writer. */
export function policyStore(path: string, cwd: string): boolean {
	const candidate = canonical(resolve(cwd, path.replace(/^~(?=\/)/, homedir())));
	const store = canonical(policyPath());
	return [store, ...criticalPaths()].some(path => criticalTarget(candidate, path));
}
export function tamperReason(ctx: Context, file = policyPath()): string {
	const loaded = loadPolicy(file);
	return loaded.error ? "Lane policy runknown: unreadable policy; operator repair required; model policy/source tampering is forbidden." : denial(loaded.policy!, scopedRepository(loaded.policy!, ctx), ctx, "policy-write", "", "Model policy/source writes are forbidden; use operator /lane-policy.");
}
/** Capability names only: do not treat arbitrary non-GitHub MCP tools as publication. */
export function mcpReason(ctx: Context | undefined, name: string, server = "", input = "", file = policyPath()): string | undefined {
	if (isGuardOff("lane-policy")) return;
	const capability = `${server} ${name}`;
	if (!/(?:github|\bgh\b)/i.test(capability) || !/(?:write|create|update|edit|delete|merge|push|comment|review|close|reopen|submit|release|mutation|workflow.*run|run.*(?:cancel|rerun))/i.test(capability)) return;
	const loaded = loadPolicy(file);
	if (loaded.error) return "Lane policy runknown: GitHub write denied; operator must repair unreadable policy and identify the train writer.";
	const policy = loaded.policy!;
	const repo = scopedRepository(policy, ctx) ?? policy.repositories.find(r => input.toLowerCase().includes(r.slug.toLowerCase()) || input.includes(r.common));
	const action = /merge/i.test(capability) ? "pr-merge" : /(?:pull|pr).*create|create.*(?:pull|pr)/i.test(capability) ? "pr-create" : /issue/i.test(capability) ? "issue-write" : /push/i.test(capability) ? "push" : "pr-comment";
	if (repo || (!ctx && policy.repositories.length)) return denial(policy, repo, ctx, action, ctx ? identity(ctx.cwd)?.branch ?? "" : "", "GitHub-write MCP capability is deny-only; use a supported direct publication command.");
}
type TrainGrant = "candidate" | "exception";
interface Admission { file?: string; branchExists?: boolean; force?: boolean; noFollowTags?: boolean; trainGrant?: TrainGrant }
function exceptionRoute(action: Action, session: string, branch: string): string {
	if (!["push", "pr-create"].includes(action)) return "";
	return ` Human-only coordinator TUI: /lane-policy exception ${session} urgent-fix ${branch} 30 <reason> or /lane-policy exception ${session} major ${branch} 30 <reason>. This allows unlimited matching pushes and PR-create attempts until expiry or revocation (default 30, maximum 60 minutes); push requires --no-follow-tags. Revoke: /lane-policy revoke grants ${session}. The lane cannot grant itself authority; otherwise use the train/orchestrator handoff.`;
}
const assigned = (r: Repository, key: "bindings" | "writers", session: string, action: Action, branch: string) =>
	r[key].some(row => row.session === session && row.branch === branch && row.actions.includes(action));
type GrantTarget = Pick<Grant, "session" | "action" | "target">;
const currentGrant = (g: Grant, { session, action, target }: GrantTarget, revision: number) =>
	g.session === session && g.action === action && g.target === target && g.revision === revision && g.expires > Date.now();
function selectPublicationGrant(grants: Grant[], repo: Repository, trainGrant?: TrainGrant): Grant | undefined {
	const ordinary = grants.find(g => !g.kind);
	if (trainGrant === "candidate") return ordinary;
	if (trainGrant === "exception") return grants.find(g => g.kind && g.by === repo.coordinator);
	return ordinary ?? grants[0];
}
function publicationGrant(policy: Policy, r: Repository, ctx: Context, action: Action, branch: string, target: string, trainGrant?: TrainGrant): Grant {
	if (!assigned(r, "bindings", ctx.session, action, branch)) throw new Error(`Session is not bound for ${action}.`);
	if (!assigned(r, "writers", ctx.session, action, branch)) throw new Error(`Session is not the writer for ${action}.`);
	const exact = { session: ctx.session, action, target };
	const matches = r.grants.filter(g => currentGrant(g, exact, policy.revision));
	const grant = selectPublicationGrant(matches, r, trainGrant);
	if (!grant) throw new Error(`No current-revision unexpired ${action} grant for ${target}.`);
	return grant;
}
function validateExceptionPublication(policy: Policy, repo: Repository, grant: Grant, admission: Admission): void {
	if (Date.now() < grant.issuedAt!) throw new Error("Exception denied: clock is before issuedAt.");
	if (protectedBranch(grant.target) || forbidden(policy, repo.slug, grant.target)) throw new Error("Exception target is protected or forbidden.");
	if (grant.action !== "push") return;
	if (admission.force) throw new Error("Exception pushes cannot force or use force-with-lease.");
	if (!admission.noFollowTags) throw new Error("Exception pushes require explicit --no-follow-tags to prevent implicit tag publication.");
	if (!admission.branchExists) throw new Error("Exception push requires an existing local refs/heads branch, not a tag or unresolved ref.");
}
/** Use only a freshly validated policy and its resolved repository. Do not log grant metadata. */
export function hasTrainPrException(policy: Policy, repo: Repository, session: string, branch: string): boolean {
	const action = "pr-create", exact = { session, action, target: branch } as const;
	if (!assigned(repo, "bindings", session, action, branch) || !assigned(repo, "writers", session, action, branch)) return false;
	const grant = repo.grants.find(g => g.kind && g.by === repo.coordinator && currentGrant(g, exact, policy.revision));
	if (!grant) return false;
	try { validateExceptionPublication(policy, repo, grant, {}); return true; }
	catch { return false; }
}
function permit(policy: Policy, r: Repository, ctx: Context, action: Action, branch: string, target: string, admission: Admission = {}): string | undefined {
	try {
		// No authorization survives an earlier hook, shell expansion or execution assessment.
		const loaded = loadPolicy(admission.file ?? policyPath());
		if (loaded.error || loaded.policy!.revision !== policy.revision) throw new Error("Policy changed or became unreadable; retry admission.");
		const current = loaded.policy!;
		const repo = current.repositories.find(repo => repo.common === r.common && repo.slug === r.slug);
		if (!repo) throw new Error("Repository is no longer enrolled.");
		const grant = publicationGrant(current, repo, ctx, action, branch, target, admission.trainGrant);
		if (grant.kind) {
			validateExceptionPublication(current, repo, grant, admission);
			if (!admission.trainGrant) orchLog("lane-policy", "exception-admission", `id=${grant.id} kind=${grant.kind} session=${ctx.session} action=${action} branch=${branch} revision=${current.revision} expires=${grant.expires} by=${grant.by} reason=${grant.reason}`);
		}
	} catch (error) {
		return denial(policy, r, ctx, action, branch, (error as Error).message) + exceptionRoute(action, ctx.session, branch);
	}
}
const protectedBranch = (branch: string) => /^(main|master|develop|development|integration|release(?:\/.*)?)$/.test(branch);
const forbidden = (policy: Policy, slug: string, target: string) => policy.forbidden.some(x => x.toLowerCase() === `${slug}/#${target}`.toLowerCase());
export function ghOptionValues(args: string[], long: string, short: string): string[] {
	const values: string[] = [];
	for (let i = 0; i < args.length; i++) {
		if (args[i] === long || args[i] === short) values.push(args[++i] ?? "");
		else if (args[i].startsWith(`${long}=`)) values.push(args[i].slice(long.length + 1));
		else if (args[i].startsWith(short) && args[i] !== short) values.push(args[i].slice(short.length));
	}
	return values;
}
function option(args: string[], long: string, short: string): string | undefined {
	const values = ghOptionValues(args, long, short);
	return values.length === 1 ? values[0] : values.length ? "?" : undefined;
}
interface GitTarget { cwd: string; args: string[]; targeted: boolean; error?: string }
/** One parser for attribution AND enforcement: attached/repeated -C is real Git syntax. */
function gitTarget(raw: string[], initial: string): GitTarget {
	const args = [...raw];
	let cwd = initial, targeted = false;
	while (args[0]?.startsWith("-")) {
		const flag = args.shift()!;
		if (["--no-pager", "--paginate", "-p", "-P", "--no-optional-locks"].includes(flag)) continue;
		if (!flag.startsWith("-C")) return { cwd, args, targeted, error: "unsupported Git global targeting/configuration options" };
		const path = flag === "-C" ? args.shift() : flag.slice(2);
		if (path === undefined || /[$`~]/.test(path)) return { cwd, args, targeted: true, error: "unresolved git -C directory" };
		cwd = resolve(cwd, path); targeted = true;
	}
	return { cwd, args, targeted };
}
/** Publication setup is authority too: writing aliases or push URL rewrites cannot be a local-work escape. */
function protectedGitConfigWrite(raw: string[]): boolean {
	const { args } = gitTarget(raw, ".");
	const key = /^(?:alias(?:\.|$)|remote\..*\.pushurl(?:=|$)|url\..*\.pushInsteadOf(?:=|$))/i;
	if (args[0] !== "config") return raw.some(a => /^-c(?:alias\.|remote\..*\.pushurl=|url\..*\.pushInsteadOf=)/i.test(a)) || raw.includes("-c") && raw.some(a => key.test(a));
	const config = args.slice(1);
	if (!config.some(a => key.test(a))) return false;
	const reading = ["get", "list", "--get", "--get-all", "--get-regexp", "--get-urlmatch", "--list", "-l"].includes(config[0]);
	const writing = config.some(a => ["set", "unset", "--add", "--replace-all", "--unset", "--unset-all", "--remove-section", "--rename-section"].includes(a));
	return writing || !reading && !(config.length === 1 && !config[0].includes("=") && key.test(config[0]));
}
function gitPublication(raw: string[]): boolean {
	return /\b(?:push|send-pack|http-push)\b/i.test(raw.join(" ")) || protectedGitConfigWrite(raw);
}
function gitCommand(policy: Policy, ctx: Context, raw: string[], namedScope: boolean, file = policyPath()): string | undefined {
	if (!gitPublication(raw)) return;
	const targetContext = gitTarget(raw, ctx.cwd);
	const { args, cwd } = targetContext;
	let identityReason = "repository lookup failed";
	const id = identity(cwd, reason => { identityReason = reason; });
	if (targetContext.targeted && !id) return denial(policy, scopedRepository(policy, ctx), ctx, "push", "", `Publication target directory cannot be resolved; use an attributable direct command. ${identityReason}.`);
	const repo = policy.repositories.find(r => r.common === id?.common);
	const scoped = !!repo || !!scopedRepository(policy, ctx) || namedScope;
	if (!scoped) return;
	const deny = (why: string, branch = id?.branch ?? "") => denial(policy, repo ?? scopedRepository(policy, ctx), ctx, "push", branch, why);
	if (targetContext.error) return deny(targetContext.error);
	if (args.length === 2 && args[0] === "stash" && args[1] === "push") return;
	if (args[0] !== "push") return deny("Git publication tokens/configuration outside direct push are deny-only (only exact stash push is exempt); hand off to the train writer/operator.");
	if (!repo) return deny(`Push target repository is not enrolled/resolved.${!id ? ` ${identityReason}.` : ""}`);
	const flags = args.slice(1).filter(a => a.startsWith("-"));
	if (flags.some(a => !["-u", "--set-upstream", "--force-with-lease", "--no-follow-tags"].includes(a))) return deny("Unsupported/ambiguous push options.");
	const positional = args.slice(1).filter(a => !a.startsWith("-"));
	if (positional.length !== 2 || positional[0] !== "origin") return deny("Use git push origin <branch>:<branch> (one explicit refspec).");
	let slug: string;
	try { slug = git(cwd, "remote", "get-url", "--push", "--all", "origin"); } catch { return deny("Cannot resolve origin push URL."); }
	const match = /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(slug);
	if (!match || match[1].toLowerCase() !== repo.slug.toLowerCase()) return deny("Origin push URL does not match enrolled GitHub repository.");
	const spec = positional[1].split(":");
	const source = spec[0] === "HEAD" ? id?.branch : spec[0].replace(/^refs\/heads\//, "");
	const target = (spec[1] ?? spec[0]).replace(/^refs\/heads\//, "");
	if (spec.length > 2 || !source || source !== target || /[+*^~]/.test(source) || protectedBranch(target)) return deny("Push must name the same non-integration writer branch at source and destination.", target);
	// Probe before the final policy/time read. A short source must not fall back to a tag.
	let branchExists = false;
	if (repo.grants.some(g => g.kind && g.session === ctx.session && g.action === "push" && g.target === target)) {
		try { git(cwd, "show-ref", "--verify", "--quiet", `refs/heads/${target}`); branchExists = true; } catch { /* Unresolved refs fail closed for exceptions only. */ }
	}
	return permit(policy, repo, ctx, "push", source, target, { file, branchExists, force: flags.includes("--force-with-lease"), noFollowTags: flags.includes("--no-follow-tags") });
}
function apiFields(args: string[]): boolean {
	return args.some(a => /^(-[fF]|--(?:raw-)?field(?:=|$))/.test(a));
}
function apiInput(args: string[]): boolean {
	return args.some(a => /^--input(?:=|$)/.test(a));
}
function apiMutation(args: string[]): boolean {
	if (args.some(a => /(?:^|\/)graphql$/i.test(a)) || apiInput(args)) return true;
	const method = option(args, "--method", "-X");
	return method ? method.toUpperCase() !== "GET" : apiFields(args);
}
/** Default-deny GH classification: unknown verbs, aliases, extensions and future routes are writes. */
function ghRead(args: string[]): boolean {
	const [kind, verb] = args;
	if (kind === "api") return option(args, "--method", "-X")?.toUpperCase() === "GET" && !apiMutation(args) && !apiFields(args);
	if (kind === "search" || kind === "auth" && verb === "status") return true;
	return ["pr", "issue", "run", "release", "workflow", "repo"].includes(kind) && ["view", "list", "status", "diff", "checks", "watch"].includes(verb);
}
function ghAction(args: string[]): string | undefined {
	if (ghRead(args)) return;
	const [kind, verb] = args;
	if (kind === "pr") return `pr-${verb ?? "write"}`;
	if (kind === "issue") return ["edit", "close", "reopen", "comment", "delete", "transfer", "pin", "unpin", "develop", "lock", "unlock"].includes(verb) ? "issue-write" : `issue-${verb ?? "write"}`;
	return `${kind ?? "github"}-write`;
}
export function ghArguments(raw: string[]): string[] {
	const args = [...raw], prefix: string[] = [];
	while (args[0] === "-R" || args[0] === "--repo" || /^(?:--repo=|-R.)/.test(args[0] ?? "")) {
		const flag = args.shift()!;
		prefix.push(flag);
		if (flag === "-R" || flag === "--repo") prefix.push(args.shift() ?? "");
	}
	return [...args, ...prefix];
}
function ghCommand(policy: Policy, ctx: Context, raw: string[], namedScope: boolean, admission: Admission = {}): string | undefined {
	const args = ghArguments(raw);
	const action = ghAction(args);
	if (!action) return;
	const explicit = option(args, "--repo", "-R");
	let identityReason = "repository lookup failed";
	const id = identity(ctx.cwd, reason => { identityReason = reason; });
	const repo = explicit ? policy.repositories.find(r => r.slug.toLowerCase() === explicit.toLowerCase()) : policy.repositories.find(r => r.common === id?.common);
	const current = scopedRepository(policy, ctx);
	if (!repo && !current && !namedScope) return;
	const branch = option(args, "--head", "-H") ?? id?.branch ?? "";
	const deny = (why: string) => denial(policy, repo ?? current, ctx, action, branch, why);
	if (action === "pr-merge") return deny("PR merge is deny-only: hand off to the train writer/operator; no local grant enables merge.");
	if (!["pr-create", "pr-comment", "issue-write"].includes(action)) return deny(`${action} has no supported scoped grant in this slice; hand off to the train writer/operator.`);
	if (!repo || !id || id.common !== repo.common || !explicit) return deny(`Mismatched repository or missing exact --repo owner/repo.${!id ? ` ${identityReason}.` : ""}`);
	if (!branch || protectedBranch(branch)) return deny("Missing/non-writer branch.");
	if (action === "pr-create") return permit(policy, repo, ctx, action, branch, branch, admission);
	const target = args[2];
	if (!target || !/^\d+$/.test(target)) return deny("Use an explicit numeric PR/issue target; issue creation has no supported grant.");
	if (forbidden(policy, repo.slug, target)) return deny("Forbidden target is closed; no grant can authorize it.");
	return permit(policy, repo, ctx, action as Action, branch, target, admission);
}
/** Exact target identity from validated fields only; query text never establishes scope. */
function publicationRepository(request: PublishRequest): string | undefined {
	if (request.kind !== "api") return "repo" in request ? request.repo : undefined;
	return /^\/?repos\/([^/?#]+)\/([^/?#]+)(?:[/?#]|$)/i.exec(decodeURIComponent(request.endpoint))?.slice(1, 3).join("/");
}
function publicationTarget(request: PublishRequest): string | undefined {
	const repo = publicationRepository(request);
	// A non-default host qualifies the key, so it never equals an enrolled github.com owner/repo slug.
	const host = "host" in request ? request.host : undefined;
	return repo && host ? `${host}/${repo}` : repo;
}
/** Typed tool/execute admission shares the raw gh authorizer, never a new grant surface. */
export function assessPublication(value: unknown, ctx: Context, file = policyPath()): string | undefined {
	if (!isGuardOff("lane-policy")) return assessPublicationRequest(value, ctx, file);
}
/** Opt-in train delivery always requires the existing lane grant, even when advisory guards are off. */
interface TrainAdmission { revision: number; via: TrainGrant }
export function assessManagedTrainLane(request: Extract<PublishRequest, { kind: "pr-create" }>, ctx: Context, admitted: TrainAdmission): boolean {
	const file = policyPath();
	return !assessPublicationRequest(request, ctx, file, admitted) && loadPolicy(file).policy?.revision === admitted.revision;
}
function assessPublicationRequest(value: unknown, ctx: Context, file: string, train?: TrainAdmission): string | undefined {
	try {
		const request = validateRequest(value);
		if (request.kind === "check") return;
		const loaded = loadPolicy(file);
		if (loaded.error) return "Lane policy runknown: publication denied; operator must repair unreadable policy and identify the train writer.";
		const ghArgs = toGhPlan(request).authority.ghArgs;
		// API (and any other) writes are admitted by target repository, not by the session's cwd binding.
		const target = publicationTarget(request);
		const namedScope = loaded.policy!.repositories.some(r => r.slug.toLowerCase() === target?.toLowerCase());
		if (train && (!namedScope || loaded.policy!.revision !== train.revision)) return "Lane policy: train authority changed.";
		return ghCommand(loaded.policy!, ctx, ghArgs, namedScope, { file, trainGrant: train?.via });
	} catch { return "Lane policy: invalid publication request."; }
}
function publicationArguments(words: string[]): string[] | undefined {
	const gh = argsOf(words, "gh");
	if (gh) return gh;
	const cli = argsOf(words, "pi-publish");
	if (!cli) return;
	try {
		const request = parseCli(cli);
		return request.kind === "help" ? [] : toGhPlan(request).authority.ghArgs;
	} catch { return ["publication"]; }
}
function invalidPublicationCli(commands: string[][]): boolean {
	try { for (const words of commands) { const cli = argsOf(words, "pi-publish"); if (cli) parseCli(cli); } }
	catch { return true; }
	return false;
}
function fallbackPublication(command: string, commands: string[][]): boolean {
	if (!/\bpi-publish\b/.test(command)) return publicationToken(command);
	return commands.some(words => {
		const cli = argsOf(words, "pi-publish");
		if (!cli) return publicationToken(words.join(" "));
		const request = parseCli(cli);
		return !["help", "check"].includes(request.kind);
	});
}
const ghPublication = (args: string[]) => args.length > 0 && !!ghAction(ghArguments(args));
/** Lexical cooperative coverage: script bodies/files and dynamically constructed tokens are not a sandbox. */
function publicationToken(text: string): boolean {
	return /\b(?:push|send-pack|http-push|gh|pi-publish)\b|\bpr\s+(?:create|merge|edit|close|reopen|comment|review|ready)\b|\bissue\s+(?:create|edit|close|reopen|comment|delete|transfer|pin|unpin|lock|unlock|develop)\b|\brelease\s+(?:create|edit|delete|upload)\b|\bworkflow\s+(?:run|disable|enable)\b|\brun\s+(?:rerun|cancel|delete)\b/i.test(text)
		|| /(?:alias\.[\w.-]+\s*(?:=|\s)|remote\.[^\s]+\.pushurl|url\.[^\s]+\.pushInsteadOf)/i.test(text);
}
const escapeText = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const AUTHORITY_TEXT = new RegExp(String.raw`\.pi/agent/(?:lane-policy|${CRITICAL_SOURCES.map(escapeText).join("|")})`);
// Shell programs that only read their file operands (output redirection is checked separately).
const SHELL_READERS = ["cat", "head", "tail", "wc", "stat", "ls", "grep", "rg", "echo", "printf", "pwd", "readlink", "jq", "diff", "cmp", "shasum", "sha256sum", "md5", "file", "sort", "uniq", "cut"];
// Commands that may sit next to a heredoc whose body merely mentions an authority path.
const DATA_COMMANDS = [...SHELL_READERS, "tee", "mkdir", "mv", "cp", "cd", "touch", "date", "true", "test", "[", "gh", "git", "sed", "find"];
// fd duplication/closing and /dev/null redirections write nothing.
const HARMLESS_REDIRECT = /(?:\d+|&)?>>?[ \t]*(?:&(?:\d+|-)|\/dev\/null)(?=[\s;&|)]|$)/g;
function authority(word: string, cwd: string): boolean {
	return word.includes(dirname(policyPath())) || AUTHORITY_TEXT.test(word) || policyFile(word, cwd) || (word.includes("=") && policyFile(word.slice(word.indexOf("=") + 1), cwd));
}
/** Literal write destinations under a `.ai-work/` directory (lane messages, state, notes) are never authority writes. */
function aiWorkDestination(path: string, cwd: string): boolean {
	return !/[$`*?\[\]{}]/.test(path) && !path.split("/").includes("..") && /(?:^|\/)\.ai-work\//.test(path) && !authority(path, cwd);
}
/** Split redirections off a simple command: `>` targets (null if any target is not allowed) and the remaining words. */
function redirections(words: string[], cwd: string, checkTargets: boolean): string[] | null {
	const rest: string[] = [];
	for (let k = 0; k < words.length; k++) {
		if (words[k] === "<") { k++; continue; } // input redirection reads
		if (words[k] === ">") {
			while (words[k + 1] === ">") k++;
			const target = words[++k];
			if (checkTargets && (target === undefined || !aiWorkDestination(target, cwd))) return null;
			continue;
		}
		rest.push(words[k]);
	}
	return rest;
}
const FIND_WRITERS = new Set(["-delete", "-exec", "-execdir", "-ok", "-okdir", "-fprint", "-fprint0", "-fprintf", "-fls"]);
const GIT_READERS = new Set(["diff", "show", "log", "status", "ls-files", "ls-tree", "blame", "grep", "cat-file", "rev-parse"]);
const GIT_UNSAFE_OPTION = /^(?:--ext-diff|--textconv|--output(?:=|$)|--open-files-in-pager|-O)/;
// Strict sed allowlist: optional address (number, $, /regex/ with no unescaped slash; one range) then p, =, l, q or Q.
const SED_ADDRESS = String.raw`(?:\d+|\$|/(?:[^/\\]|\\.)*/)`;
const SED_COMMAND = String.raw`(?:${SED_ADDRESS}(?:,${SED_ADDRESS})?)?\s*(?:[p=l]|[qQ]\d*)`;
const SED_SCRIPT = new RegExp(String.raw`^\s*${SED_COMMAND}(?:\s*;\s*${SED_COMMAND})*\s*;?\s*$`);
/** True only for a sed invocation whose every option and script is in the read-only allowlist. */
function sedReadOnly(args: string[]): boolean {
	const scripts: string[] = [];
	let sawScript = false, i = 0;
	for (; i < args.length; i++) {
		const a = args[i];
		if (a === "--") { i++; break; }
		if (!a.startsWith("-") || a === "-") break;
		if (/^--(?:quiet|silent|posix)$/.test(a)) continue;
		if (a.startsWith("--expression=")) { scripts.push(a.slice(13)); sawScript = true; continue; }
		if (a === "--expression") { if (args[i + 1] === undefined) return false; scripts.push(args[++i]); sawScript = true; continue; }
		const cluster = /^-([nErsuz]*)(e?)$/.exec(a);
		if (!cluster) return false;
		if (cluster[2]) { if (args[i + 1] === undefined) return false; scripts.push(args[++i]); sawScript = true; }
	}
	if (!sawScript) { if (args[i] === undefined) return false; scripts.push(args[i]); }
	return scripts.every(sc => SED_SCRIPT.test(sc));
}
/** Strict git allowlist: bare `git` (no env/prefix words), no config/pager/exec globals, read-only subcommand, no helper-running options. */
function gitReadOnly(rest: string[]): boolean {
	if (rest[0] !== "git" && !rest[0]?.endsWith("/git")) return false;
	const args = rest.slice(1);
	while (args[0]?.startsWith("-")) {
		const flag = args.shift()!;
		if (["--no-pager", "--no-optional-locks", "-P"].includes(flag)) continue;
		if (flag === "-C") { const path = args.shift(); if (path === undefined || /[$`~]/.test(path)) return false; continue; }
		return false;
	}
	return GIT_READERS.has(args[0]) && !args.some(a => GIT_UNSAFE_OPTION.test(a));
}
/** Read-only forms of programs that can also write. The program must be the first word: env/prefix words disqualify. */
function readOnlyForm(rest: string[]): boolean {
	const name = rest[0]?.split("/").pop();
	if (name === "sed") return sedReadOnly(rest.slice(1));
	if (name === "find") return !rest.some(a => FIND_WRITERS.has(a));
	if (name === "git") return gitReadOnly(rest);
	return false;
}
function shellCommandSafe(words: string[], cwd: string): boolean {
	const rest = redirections(words, cwd, true);
	if (!rest) return false;
	if (!rest.length || SHELL_READERS.some(p => argsOf(rest, p)) || readOnlyForm(rest)) return true;
	const operands = (p: string) => argsOf(rest, p)?.filter(w => !w.startsWith("-"));
	const tee = operands("tee");
	if (tee) return tee.every(w => aiWorkDestination(w, cwd));
	const cp = operands("cp");
	if (cp) return !argsOf(rest, "cp")!.some(w => /^(?:-[a-zA-Z]*t|--target)/.test(w)) && cp.length >= 2 && aiWorkDestination(cp[cp.length - 1], cwd);
	for (const p of ["mkdir", "touch", "mv", "cd"]) {
		const args = operands(p);
		if (args) return !args.some(w => authority(w, cwd));
	}
	return false;
}
function tampering(command: string, ctx: Context): boolean {
	const commands = expandedCommands(command.replace(HARMLESS_REDIRECT, " "), 0, true);
	const words = commands.flat().some(w => authority(w, ctx.cwd));
	if (!words && !command.includes(dirname(policyPath())) && !AUTHORITY_TEXT.test(command)) return false;
	// Mentioned only in heredoc bodies or comments: data, unless a command could execute it.
	if (!words) return commands.some(w => { const rest = redirections(w, ctx.cwd, false)!; return rest.length > 0 && !DATA_COMMANDS.some(p => argsOf(rest, p)); });
	// Authority files are read-only to shell tools. Unknown writers (links, downloads, dd,
	// interpreters, patches, etc.) do not need individual mutation-verb exceptions. Writes
	// whose destination is under `.ai-work/` are allowed.
	return commands.some(w => !shellCommandSafe(w, ctx.cwd));
}
const PATH_WRITERS = ["rm", "rmdir", "mv", "cp", "ln", "tee", "mkdir", "touch", "sed", "install", "truncate", "dd", "chmod", "find", "unlink", "rsync"];
const OPAQUE = /^(?:sh|bash|zsh|dash|ksh|fish|node|deno|bun|python[\d.]*|perl|ruby|php|osascript|awk|gawk|xargs|env|eval|source|\.|sudo|exec|make|swift|lua|tclsh|Rscript|osacompile|command|nohup|time)$/;
/** Could `word` (after statically known ~ and quote removal) name, contain, or glob-match the operator policy store? Unresolvable parts count as matching. */
function storeWord(word: string, cwd: string | undefined, store: string): boolean {
	const eq = word.indexOf("=");
	if (eq > 0 && !word.startsWith("-") && storeWord(word.slice(eq + 1), cwd, store)) return true;
	const w = word.replace(/\\/g, "").replace(/^~(?=\/|$)/, homedir());
	const meta = w.search(/[*?\[{$`]/);
	if (!isAbsolute(w) && cwd === undefined) return true;
	if (meta < 0) {
		const p = canonical(resolve(cwd ?? "/", w));
		return p === store || store.startsWith(`${p}${sep}`) || p.startsWith(`${store}.`);
	}
	if (meta === 0 || cwd === undefined && !isAbsolute(w)) return true;
	const prefix = w.slice(0, meta), slash = prefix.lastIndexOf("/") + 1;
	const base = join(canonical(resolve(cwd ?? "/", prefix.slice(0, slash) || ".")), prefix.slice(slash));
	return store.startsWith(base);
}
/**
 * For a setup writer only: can this command write, delete, move or glob over the operator policy store
 * (or an ancestor directory of it)? Every operand of a path-writing program is a candidate target.
 * Opaque interpreters whose targets cannot be determined are denied if the command mentions the store in any form.
 */
function storeAtRisk(command: string, ctx: Context): boolean {
	const stores = [canonical(policyPath()), ...criticalPaths()];
	const risk = (word: string, cwd: string | undefined) => stores.some(store => storeWord(word, cwd, store));
	if (/^apply_patch /.test(command)) {
		const targets = [...command.matchAll(/\*\*\* (?:Update File|Add File|Delete File|Move to): ?([^\\"\n]+)/g)].map(m => m[1].trim());
		return targets.some(t => risk(t, ctx.cwd));
	}
	// Structural rule: any word naming the policy dir or policy.json (raw, unquoted, ~/$HOME-expanded) means every segment must be strictly read-only.
	const plain = (w: string) => w.replace(/[\\'"]/g, "").replace(/^(?:[^/=]*=)?~(?=\/)/, m => m.replace("~", homedir())).replace(/\$\{?HOME\}?/g, homedir());
	const segments = expandedCommands(command, 0, true);
	const benign = (x: string) => x.split(`${dirname(policyPath())}/README.md`).join("").split(`${dirname(policyPath())}/setup-writers.json`).join("");
	const names = (w: string) => [w, plain(w)].map(benign).some(x => x.includes(dirname(policyPath())) || x.includes(".pi/agent/lane-policy") || x.includes("policy.json") || AUTHORITY_TEXT.test(x) || criticalPaths().some(path => x.includes(path)));
	if (segments.some(words => words.some(names))) {
		return !segments.every(words => !words.includes(">") && (words.length === 0 || argsOf(words, "cd") !== undefined || SHELL_READERS.some(r => argsOf(words, r)) || readOnlyForm(words.filter(w => w !== "<")) ));
	}
	let cwd: string | undefined = ctx.cwd;
	const mention = /polic|lane/i.test(command.replace(/[\\'"`]/g, "").replace(/lane-policy(?:\.test)?\.ts|lane-policy\/README\.md/g, "").replace(/\S*\.ai-work\/(?:(?!\.\.(?:\/|$))[\w.-]+\/?)*/g, ""));
	for (const words of expandedCommands(command, 0, true)) {
		const cd = argsOf(words, "cd");
		if (cd) {
			const path = cd.find(a => !a.startsWith("-"));
			cwd = path !== undefined && cwd !== undefined && !/[*?\[{$`]/.test(path) ? resolve(cwd, path.replace(/^~(?=\/|$)/, homedir())) : undefined;
			continue;
		}
		const rest = words.filter((w, k) => w !== ">" && w !== "<" && words[k - 1] !== "<" && words[k - 1] !== ">");
		if (words.some((w, k) => w === ">" && words[k + 1] !== undefined && risk(words[k + 1], cwd))) return true;
		const i = rest.findIndex(w => !/^[A-Za-z_]\w*=/.test(w));
		const name = rest[i]?.split("/").pop() ?? "";
		if (name === "git" && rest.some(w => w === "clean" || w === "rm") && cwd !== undefined && stores.some(store => store.startsWith(cwd!))) return true;
		if (PATH_WRITERS.includes(name)) { if (!readOnlyForm(rest.slice(i)) && rest.slice(i + 1).some(w => risk(w, cwd))) return true; continue; }
		if (OPAQUE.test(name) && mention) return true;
	}
	return false;
}
function commandAdmission(command: string, ctx: Context, file: string): string | undefined {
	if (isSetupWriter(ctx) ? storeAtRisk(command, ctx) : tampering(command, ctx)) return tamperReason(ctx, file);
	if (invalidPublicationCli(expandedCommands(command, 0, true))) return "Lane policy: invalid publication request.";
}
export function assessCommand(command: string, ctx: Context, file = policyPath(), depth = 0): string | undefined {
	if (isGuardOff("lane-policy")) return;
	const admission = commandAdmission(command, ctx, file);
	if (admission) return admission;
	const commands = expandedCommands(command, 0, true);
	const loaded = loadPolicy(file);
	if (loaded.error) return fallbackPublication(command, commands) ? "Lane policy runknown: publication denied; operator must repair unreadable policy and identify the train writer." : undefined;
	const policy = loaded.policy!;
	if (!policy.repositories.length) return;
	const namedScope = commands.some(words => {
		const raw = argsOf(words, "git");
		if (raw) {
			const target = gitTarget(raw, ctx.cwd);
			return !!target.error && gitPublication(raw) || target.targeted && policy.repositories.some(r => r.common === identity(target.cwd)?.common);
		}
		const gh = publicationArguments(words);
		return !!gh && policy.repositories.some(r => gh.some(a => a.toLowerCase().includes(r.slug.toLowerCase())));
	});
	if (publicationToken(command) && /\|\s*(?:\S*\/)?(?:sh|bash|zsh|dash|node|python[\d.]*|perl|ruby|sed|xargs|env)\b/.test(command) && (scopedRepository(policy, ctx) || namedScope)) return denial(policy, scopedRepository(policy, ctx), ctx, /\bpush\b/.test(command) ? "push" : "publication", identity(ctx.cwd)?.branch ?? "", "Piped execution contains a publication token; use an attributable direct command.");
	let actor = { ...ctx };
	let unresolvedCwd = false;
	for (const words of commands) {
		const cd = argsOf(words, "cd");
		if (cd) {
			const paths = cd.filter(a => !["-P", "-L", "--"].includes(a));
			if (paths.length !== 1 || /[$`~]/.test(paths[0]) || paths[0] === "-") unresolvedCwd = true;
			else actor.cwd = resolve(actor.cwd, paths[0]);
			continue;
		}
		const gitArgs = argsOf(words, "git"), ghArgs = publicationArguments(words);
		const scoped = !!scopedRepository(policy, actor) || namedScope;
		const action = /\bpush\b/.test(words.join(" ")) ? "push" : /\bpr\s+create\b/.test(words.join(" ")) ? "pr-create" : /\bpr\s+merge\b/.test(words.join(" ")) ? "pr-merge" : "publication";
		const deny = (why: string) => denial(policy, scopedRepository(policy, actor), actor, action, identity(actor.cwd)?.branch ?? "", why);
		const directPublication = gitArgs ? gitPublication(gitArgs) : ghArgs ? ghPublication(ghArgs) : false;
		if (directPublication) {
			if (unresolvedCwd || words.some(w => /^(?:GIT_[\w]+|GH_REPO|GH_HOST)=/.test(w)) || /\benv\b.*(?:--chdir|\s-C)/.test(command) || /[$`<>]/.test(command)) return deny("Publication has unresolved cwd/environment/expansion/redirection; use an attributable direct command.");
			const reason = gitArgs ? gitCommand(policy, actor, gitArgs, namedScope, file) : ghCommand(policy, actor, ghArgs!, namedScope, { file });
			if (reason) return reason;
			continue;
		}
		if (gitArgs || ghArgs || !scoped || !publicationToken(words.join(" "))) continue;
		if (["echo", "printf", "cat", "grep", "rg"].some(p => argsOf(words, p))) continue; // incidental quoted text is not execution
		// A literal shell/eval payload can use the same assessor and exact grants. Other opaque code
		// containing publication tokens cannot be attributed safely and must hand off.
		const shell = ["sh", "bash", "zsh", "dash"].map(p => argsOf(words, p)).find(Boolean);
		const evalArgs = argsOf(words, "eval");
		const payload = shell?.find((w, i) => i > 0 && /^-[a-z]*c[a-z]*$/.test(shell[i - 1])) ?? evalArgs?.join(" ");
		if (payload && depth < 4) {
			const inner = expandedCommands(payload, 0, true);
			if (inner.some(w => argsOf(w, "git") || publicationArguments(w))) {
				const reason = assessCommand(payload, actor, file, depth + 1);
				if (reason) return reason;
				continue;
			}
		}
		return deny("Opaque execution contains a publication token without an attributable matching writer+grant; use a supported direct command.");
	}
}

function mintException(policy: Policy, repo: Repository, args: string[], ctx: Context): void {
	const [session, kind, rawBranch, ...words] = args;
	if (!["urgent-fix", "major"].includes(kind) || !nonblank(session) || !nonblank(rawBranch)) throw new Error("Usage: exception session urgent-fix|major branch [minutes 1..60] <reason>");
	const minutes = /^[+-]?\d/.test(words[0] ?? "") ? Number(words.shift()) : 30;
	if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 60) throw new Error("Exception window must be 1..60 minutes (default 30).");
	const reason = words.join(" ").trim();
	if (!exceptionReason(reason)) throw new Error("Exception reason must be 1..200 characters without control characters.");
	const branch = rawBranch.replace(/^refs\/heads\//, "");
	if (!exceptionBranch(branch) || protectedBranch(branch) || forbidden(policy, repo.slug, branch)) throw new Error("Exception requires an exact non-integration, non-forbidden branch.");
	const required: Action[] = ["push", "pr-create"];
	const binding = repo.bindings.find(b => b.session === session);
	if (binding && (binding.branch !== branch || !required.every(a => binding.actions.includes(a)))) throw new Error("Exception cannot widen or replace an existing session binding.");
	if (repo.writers.some(w => w.branch === branch && w.session !== session)) throw new Error("Another session is already the writer for this branch.");
	if (!binding) repo.bindings.push({ session, lane: "exception", branch, actions: [...required] });
	const missing = required.filter(a => !repo.writers.some(w => w.session === session && w.branch === branch && w.actions.includes(a)));
	if (missing.length) repo.writers.push({ session, branch, actions: missing });
	const issuedAt = Date.now();
	for (const action of required) repo.grants.push({ session, action, target: branch, issuedAt, expires: issuedAt + minutes * 60000, revision: policy.revision,
		id: randomUUID(), kind: kind as "urgent-fix" | "major", reason, by: ctx.session });
}

function changeTrainDelivery(repo: Repository, [command, candidate, ...rest]: string[]): void {
	if (rest.length || !["on", "candidate", "off"].includes(command) || (command === "off" && candidate !== undefined)) throw new Error("Usage: train on [branch] | train candidate [branch] | train off");
	if ((command === "on") === !!repo.trainDelivery) throw new Error(repo.trainDelivery ? "Train delivery is already enrolled; use train candidate." : "Train delivery is not enrolled; use train on.");
	if (command === "off") { delete repo.trainDelivery; return; }
	if (candidate !== undefined && !isTrainDeliveryBranch(candidate)) throw new Error("Train delivery requires an exact non-integration branch.");
	repo.trainDelivery = candidate === undefined ? {} : { candidate };
}

/** Only invoked by the operator slash-command boundary, never by tool calls. */
function mutateAuthority(policy: Policy, words: string[], ctx: Context, id: Identity): void {
	const [verb, ...args] = words;
	let repo = policy.repositories.find(r => r.common === id.common);
	const override = args.at(-1) === "--override";
	if (override) args.pop();
	if (verb === "bootstrap") {
		if (repo || args.length !== 1 || !/^[\w.-]+\/[\w.-]+$/.test(args[0])) throw new Error("Usage: bootstrap owner/repo (unenrolled repository only)");
		policy.repositories.push({ common: id.common, slug: args[0], coordinator: ctx.session, bindings: [], writers: [], grants: [] });
		return;
	}
	if (!repo) throw new Error("Repository is not enrolled; bootstrap first.");
	if (verb === "exception") {
		if (override || args.includes("--override")) throw new Error("Exception grants do not support --override; only the coordinator's human TUI confirmation may mint them.");
		if (repo.coordinator !== ctx.session) throw new Error("Only this repository's coordinator may mint exception grants.");
		mintException(policy, repo, args, ctx); return;
	}
	if (verb === "train") {
		if (override || repo.coordinator !== ctx.session) throw new Error("Only this repository's coordinator may change train delivery; use coordinator transfer first.");
		changeTrainDelivery(repo, args); return;
	}
	if (repo.coordinator !== ctx.session && !override) throw new Error("Only this repository's coordinator may mutate policy (operator --override requires confirmation).");
	if (verb === "coordinator" && args.length === 1) { repo.coordinator = args[0]; return; }
	if (verb === "forbid" && args.length === 1) { policy.forbidden.push(args[0]); return; }
	if (verb === "clear-forbidden" && args.length === 1) { policy.forbidden = policy.forbidden.filter(target => target !== args[0]); return; }
	if (verb === "enroll" && args.length === 4) {
		const [session, lane, branch, list] = args;
		const allowed = list.split(",") as Action[];
		if (!actions(allowed) || protectedBranch(branch)) throw new Error("Invalid actions or integration branch.");
		if (repo.bindings.some(b => b.session === session)) throw new Error("Session already enrolled; revoke it first.");
		repo.bindings.push({ session, lane, branch, actions: allowed }); return;
	}
	if (verb === "writer" && args.length === 3) {
		const [session, branch, list] = args;
		const allowed = list.split(",") as Action[];
		if (!actions(allowed)) throw new Error("Invalid actions.");
		if (repo.writers.some(w => w.branch === branch && w.actions.some(a => allowed.includes(a)))) throw new Error("Writer already assigned; revoke writer first.");
		repo.writers.push({ session, branch, actions: allowed }); return;
	}
	if (verb === "grant" && args.length === 5) {
		const [session, action, target, ttl, confirm] = args;
		if (!actions([action]) || !/^\d+$/.test(ttl) || +ttl < 1 || +ttl > 60 || confirm !== "minutes") throw new Error("Usage: grant session action exact-target 1..60 minutes");
		if (forbidden(policy, repo.slug, target)) throw new Error("Forbidden target cannot be granted.");
		repo.grants.push({ session, action: action as Action, target, expires: Date.now() + +ttl * 60000, revision: policy.revision }); return;
	}
	if (verb === "revoke" && args.length === 2) {
		const [kind, session] = args;
		if (!["session", "writer", "grants"].includes(kind)) throw new Error("Usage: revoke session|writer|grants session-id");
		repo.grants = repo.grants.filter(g => g.session !== session);
		if (kind !== "grants") repo.writers = repo.writers.filter(w => w.session !== session);
		if (kind === "session") repo.bindings = repo.bindings.filter(b => b.session !== session);
		return;
	}
	throw new Error("Unknown command/arguments. Use /lane-policy help.");
}

/** Every authority change invalidates prior grants; ACKs are visibility only, not authority. */
export function mutate(policy: Policy, words: string[], ctx: Context, id: Identity): void {
	const next = structuredClone(policy);
	next.revision++;
	mutateAuthority(next, words, ctx, id);
	validatePolicy(next);
	Object.assign(policy, next);
}
export function acknowledge(policy: Policy, ctx: Context, id: Identity, revision: number): void {
	if (revision !== policy.revision) throw new Error("ACK must name the current policy revision; inspect status and retry.");
	const repo = policy.repositories.find(r => r.common === id.common);
	if (!repo || !(repo.coordinator === ctx.session || repo.bindings.some(b => b.session === ctx.session))) throw new Error("Only an explicitly bound session or coordinator may ACK this repository.");
	policy.acknowledgements = policy.acknowledgements.filter(a => a.common !== id.common || a.session !== ctx.session);
	policy.acknowledgements.push({ common: id.common, session: ctx.session, revision });
}
/** Bounded current context, rederived after restart/compaction; never an authorization cache. */
export function policyContext(ctx: Context): string | undefined {
	const loaded = loadPolicy();
	if (loaded.error) return loaded.error;
	const policy = loaded.policy!;
	if (!policy.repositories.length) return;
	const id = identity(ctx.cwd);
	const repos = policy.repositories.filter(r => r.common === id?.common || r.coordinator === ctx.session || r.bindings.some(b => b.session === ctx.session));
	if (!repos.length) return;
	const details = repos.slice(0, 3).map(r => {
		const b = r.bindings.find(b => b.session === ctx.session);
		const ack = policy.acknowledgements.find(a => a.common === r.common && a.session === ctx.session);
		const visibility = !ack ? "missing" : ack.revision === policy.revision ? "current" : `stale r${ack.revision}`;
		const writer = r.writers.filter(w => w.session === ctx.session).map(w => `${w.branch}:${w.actions.join(",")}`).join(";") || "none";
		return `${r.slug}: ACK=${visibility}, lane=${b?.lane ?? "unbound"}, branch=${b?.branch ?? "none"}, writer=${writer}`;
	});
	return `Lane policy r${policy.revision} (${isGuardOff("lane-policy") ? "OFF by operator" : "on"}). ${details.join(" | ")}. ACK is visibility only; only current-revision, unexpired exact grants authorize publication. /lane-policy status; /lane-policy ack ${policy.revision}.`.slice(0, 1800);
}
