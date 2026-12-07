import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import os from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { hasTrainPrException, isTrainDeliveryBranch, loadPolicy, policyPath, type Repository } from "./lane-policy.ts";
import { nativeGuardGit } from "./train-guard.ts";
import { loadManifest, slug, trainHome } from "./train-manifest.mjs";

type Git = typeof nativeGuardGit;
export interface TrainPrCreate {
	cwd: string;
	/** From the live SDK session at the trusted in-process boundary; absent for standalone callers. */
	session?: string;
	/** Verified effective target. An unattributable target must be omitted, not guessed from origin. */
	target?: { host: string; slug: string };
	head?: string;
}
export type TrainPrDenial = "train-policy-unavailable" | "train-target-unresolved" | "train-owner-required"
	| "train-head-mismatch" | "train-candidate-unavailable";
export type TrainPrApproval = { kind: "allow"; via: "candidate" | "exception"; revision: number; evidence: string };
export type TrainPrDecision = { kind: "not-managed" } | TrainPrApproval | { kind: "deny"; reason: TrainPrDenial };
const deny = (reason: TrainPrDenial): TrainPrDecision => ({ kind: "deny", reason });
const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const REPO = /^[\w.-]+\/[\w.-]+$/;
const GITHUB_ORIGIN = /^(?:https:\/\/(?:[^/@\s]+@)?github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i;

function query(git: Git, cwd: string, ...args: string[]): string | undefined {
	if (!isAbsolute(cwd)) return;
	try { return git(cwd, args).trim() || undefined; } catch { return; }
}
function canonical(path: string): string | undefined {
	try { return realpathSync(path); } catch { return; }
}
function checkoutScope(git: Git, cwd: string) {
	const common = query(git, cwd, "rev-parse", "--git-common-dir");
	const urls = query(git, cwd, "remote", "get-url", "--all", "origin")?.split("\n") ?? [];
	return {
		common: common && canonical(resolve(cwd, common)),
		origins: urls.map(url => GITHUB_ORIGIN.exec(url)?.[1].toLowerCase()),
	};
}
type CheckoutScope = ReturnType<typeof checkoutScope>;
const matchesRepository = (at: CheckoutScope, repo: Repository, slug: string) =>
	at.common === repo.common && at.origins.length === 1 && at.origins[0] === slug;
const isCommit = (value: unknown): value is string => typeof value === "string" && SHA.test(value);
function localCommit(git: Git, cwd: string, ref: string): string | undefined {
	const sha = query(git, cwd, "rev-parse", "--verify", `${ref}^{commit}`);
	return isCommit(sha) ? sha : undefined;
}

async function registeredManifest(repo: string, branch: string) {
	// Do not accept PI_TRAIN_DIR or the adapter's env/--train. Look up only the operator's pin.
	const home = trainHome({ HOME: os.homedir() });
	if (!(await lstat(home)).isDirectory()) return;
	const key = repo.replace("/", "__");
	const dirs = (await readdir(home, { withFileTypes: true })).filter(entry => entry.name.toLowerCase() === key);
	if (dirs.length !== 1 || !dirs[0].isDirectory()) return;
	const file = join(home, dirs[0].name, `${slug(branch)}.json`);
	if (!(await lstat(file)).isFile()) return;
	return loadManifest(file, branch);
}

function isOpenCandidate(manifest: Awaited<ReturnType<typeof registeredManifest>>, slug: string): boolean {
	// A shipped or already recorded PR must never fall back to creation.
	if (!manifest || manifest.repo !== slug || manifest.state !== "open" || manifest.pr !== null) return false;
	if (!isCommit(manifest.head) || !(manifest.shippedHead === null || isCommit(manifest.shippedHead))) return false;
	const base = manifest.base;
	return isCommit(base?.sha) && typeof base.ref === "string" && /^origin\/.+/.test(base.ref) && Array.isArray(manifest.items);
}

function isCurrentCheckout(git: Git, worktree: string, branch: string, sha: string): boolean {
	const root = query(git, worktree, "rev-parse", "--show-toplevel");
	if (!root || canonical(root) !== worktree) return false;
	const ref = `refs/heads/${branch}`;
	return query(git, worktree, "symbolic-ref", "--quiet", "HEAD") === ref
		&& localCommit(git, worktree, ref) === sha && localCommit(git, worktree, "HEAD") === sha;
}

async function candidateEvidence(git: Git, repo: Repository, slug: string, branch: string): Promise<string | undefined> {
	try {
		const manifest = await registeredManifest(slug, branch);
		if (!isOpenCandidate(manifest, slug)) return;
		const path = manifest.worktree;
		const worktree = typeof path === "string" && isAbsolute(path) ? canonical(path) : undefined;
		if (!worktree || !matchesRepository(checkoutScope(git, worktree), repo, slug) || !isCurrentCheckout(git, worktree, branch, manifest.head)) return;
		// Bind the pilot's approval to this manifest without retaining or emitting its contents.
		return createHash("sha256").update(JSON.stringify([worktree, manifest])).digest("hex");
	} catch { return; }
}

function resolveScope(managed: Repository[], { cwd, target }: TrainPrCreate, git: Git) {
	if (!managed.length) return { kind: "not-managed" } as const;
	const at = checkoutScope(git, cwd);
	const slug = target?.host.toLowerCase() === "github.com" && REPO.test(target.slug) ? target.slug.toLowerCase() : undefined;
	const matches = managed.filter(r => r.common === at.common || r.slug.toLowerCase() === slug || at.origins.includes(r.slug.toLowerCase()));
	if (!matches.length) return { kind: "not-managed" } as const;
	const [repo] = matches;
	if (matches.length !== 1 || !slug || repo.slug.toLowerCase() !== slug
		|| !matchesRepository(at, repo, slug)) return { kind: "mismatch" } as const;
	return { kind: "matched", repo, slug } as const;
}

function accountPolicy() {
	// Standalone callers can change HOME, but not the OS account's lane-policy store.
	try {
		const home = os.userInfo().homedir;
		if (isAbsolute(home)) return loadPolicy(policyPath(home)).policy;
	} catch { /* Unresolved account storage is not evidence of non-enrollment. */ }
}

/** The CLI boundary has no SDK actor. Only establish whether it must refuse a write. */
export function standaloneTrainDenial(input: Pick<TrainPrCreate, "cwd" | "target">, pushes = false): TrainPrDenial | undefined {
	const policy = accountPolicy();
	if (!policy) return "train-policy-unavailable";
	const managed = policy.repositories.filter(r => r.trainDelivery !== undefined);
	if (resolveScope(managed, input, nativeGuardGit).kind !== "not-managed") return "train-owner-required";
	if (!pushes || !managed.length) return;
	const urls = query(nativeGuardGit, input.cwd, "remote", "get-url", "--push", "--all", "origin")?.split("\n") ?? [];
	const slugs = urls.map(url => GITHUB_ORIGIN.exec(url)?.[1].toLowerCase());
	if (managed.some(r => slugs.includes(r.slug.toLowerCase()))) return "train-owner-required";
}

/** PR-create only. Keep transport/scanning and the writer's remote existing-PR check independent. */
export async function decideTrainPrAuthority(input: TrainPrCreate, git: Git = nativeGuardGit): Promise<TrainPrDecision> {
	const { policy } = loadPolicy();
	if (!policy) return deny("train-policy-unavailable");
	const scope = resolveScope(policy.repositories.filter(r => r.trainDelivery !== undefined), input, git);
	if (scope.kind === "not-managed") return scope;
	if (scope.kind === "mismatch") return deny("train-target-unresolved");
	const { repo, slug } = scope;
	const { cwd, session, head } = input;
	if (!session) return deny("train-owner-required");
	if (!isTrainDeliveryBranch(head) || !query(git, cwd, "symbolic-ref", "--quiet", "HEAD")?.startsWith("refs/heads/")) return deny("train-head-mismatch");
	const candidate = repo.trainDelivery!.candidate;
	// An exception can cover an item, never impersonate the candidate owner.
	if (head !== candidate && hasTrainPrException(policy, repo, session, head)) {
		const evidence = localCommit(git, cwd, `refs/heads/${head}`);
		if (loadPolicy().policy?.revision !== policy.revision) return deny("train-policy-unavailable");
		if (evidence && hasTrainPrException(policy, repo, session, head)) return { kind: "allow", via: "exception", revision: policy.revision, evidence };
	}
	if (session !== repo.coordinator) return deny("train-owner-required");
	if (!candidate) return deny("train-candidate-unavailable");
	if (head !== candidate) return deny("train-head-mismatch");
	const evidence = await candidateEvidence(git, repo, slug, candidate);
	if (!evidence) return deny("train-candidate-unavailable");
	// The manifest read yields; an intervening owner/pin change cannot authorize this attempt.
	if (loadPolicy().policy?.revision !== policy.revision) return deny("train-policy-unavailable");
	return { kind: "allow", via: "candidate", revision: policy.revision, evidence };
}
