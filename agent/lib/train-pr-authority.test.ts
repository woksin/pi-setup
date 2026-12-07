import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { emptyPolicy, loadPolicy, mutate, policyPath, savePolicy, type Policy } from "./lane-policy.ts";
import { manifestPath } from "./train-manifest.mjs";
import { decideTrainPrAuthority, type TrainPrCreate, type TrainPrDecision, type TrainPrDenial } from "./train-pr-authority.ts";

const TRAIN = "train/today", ITEM = "work/item", OWNER = "owner-session", WORKER = "worker-session";
const REPO = "Org/Repo", SHA = "a".repeat(40), OTHER_SHA = "b".repeat(40);
function allowed(decision: TrainPrDecision, via = "candidate") {
	assert.equal(decision.kind, "allow");
	assert.equal(decision.via, via);
	assert.equal(decision.revision, loadPolicy().policy!.revision);
	assert.match(decision.evidence, /^[a-f0-9]{40,64}$/);
}
const denied = (reason: TrainPrDenial) => ({ kind: "deny", reason });

function fixture(t: TestContext) {
	const scratch = resolve(".ai-work/train-pr-authority");
	mkdirSync(scratch, { recursive: true });
	const home = realpathSync(mkdtempSync(join(scratch, "fixture-")));
	const env = (key: string, value: string) => {
		const before = process.env[key]; process.env[key] = value;
		t.after(() => { if (before === undefined) delete process.env[key]; else process.env[key] = before; });
	};
	env("HOME", home);
	t.after(() => rmSync(home, { recursive: true, force: true }));
	const cwd = join(home, "owner-checkout"), worktree = join(home, "candidate-checkout"), common = join(cwd, ".git");
	const outside = join(home, "other-checkout"), outsideCommon = join(outside, ".git");
	for (const path of [common, worktree, outsideCommon]) mkdirSync(path, { recursive: true });
	const origin = `git@github.com:${REPO}.git`;
	const checkouts = new Map([
		[cwd, { common, branch: "owner/other", origin, head: OTHER_SHA }],
		[worktree, { common, branch: TRAIN, origin, head: SHA }],
		[outside, { common: outsideCommon, branch: TRAIN, origin: "https://github.com/Org/Other.git", head: SHA }],
	]);
	const refs = new Map([[TRAIN, SHA], [ITEM, OTHER_SHA]]);
	const unknown: string[] = [];
	t.after(() => assert.deepEqual(unknown, []));
	let beforeGit: ((args: string) => void) | undefined;
	function git(path: string, args: string[]): string {
		const state = checkouts.get(path);
		if (!state) throw new Error("not a repository");
		const command = args.join(" "); beforeGit?.(command);
		switch (command) {
			case "rev-parse --git-common-dir": return state.common;
			case "rev-parse --show-toplevel": return path;
			case "remote get-url --all origin": return state.origin;
			case "symbolic-ref --quiet HEAD": return state.branch ? `refs/heads/${state.branch}` : "";
			case "rev-parse --verify HEAD^{commit}": return state.head;
			default: {
				const branch = /^rev-parse --verify refs\/heads\/(.+)\^\{commit\}$/.exec(command)?.[1];
				if (branch) return refs.get(branch) ?? "";
				unknown.push(command); throw new Error("unsupported mock Git query");
			}
		}
	}
	function update(...words: string[]) {
		const last = loadPolicy().policy!;
		const expected = JSON.stringify(last);
		mutate(last, words, { cwd, session: OWNER }, { common, root: cwd, branch: "owner/other" });
		savePolicy(last, expected);
	}
	function revise(edit: (p: Policy) => void) {
		const current = loadPolicy().policy!, expected = JSON.stringify(current);
		current.revision++;
		edit(current);
		savePolicy(current, expected);
	}
	function manifest(overrides: Record<string, unknown> = {}, env: NodeJS.ProcessEnv = { HOME: home }) {
		const file = manifestPath(env, REPO, TRAIN);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, JSON.stringify({ v: 1, repo: REPO, train: TRAIN, worktree, head: SHA, state: "open", pr: null,
			base: { ref: "origin/main", sha: OTHER_SHA }, items: [], shippedHead: null, owner: "not-a-session", ...overrides }));
		return file;
	}
	const request: TrainPrCreate = { cwd, session: OWNER, target: { host: "github.com", slug: "org/repo" }, head: TRAIN };
	return { cwd, worktree, outside, home, origin, checkouts, refs, env, update, revise, manifest,
		onGit: (fn: typeof beforeGit) => { beforeGit = fn; },
		decide: (input: Partial<TrainPrCreate> = {}) => decideTrainPrAuthority({ ...request, ...input }, git) };
}

test("train PR enrollment is opt-in and works across linked worktrees; pin and owner are reread", async t => {
	const f = fixture(t);
	assert.deepEqual(await f.decide(), { kind: "not-managed" });
	f.update("bootstrap", REPO);
	f.manifest();
	assert.deepEqual(await f.decide(), { kind: "not-managed" });
	f.update("train", "on");
	assert.deepEqual(await f.decide(), denied("train-candidate-unavailable"));
	f.update("train", "candidate", TRAIN);
	allowed(await f.decide());
	allowed(await f.decide({ cwd: f.worktree }));
	assert.deepEqual(await f.decide({ cwd: f.worktree, session: WORKER }), denied("train-owner-required"));
	f.update("coordinator", WORKER);
	assert.deepEqual(await f.decide(), denied("train-owner-required"));
	allowed(await f.decide({ session: WORKER }));
	f.revise(p => { p.repositories[0].trainDelivery = { candidate: "train/tomorrow" }; });
	assert.deepEqual(await f.decide({ session: WORKER }), denied("train-head-mismatch"));
	f.revise(p => { delete p.repositories[0].trainDelivery; });
	assert.deepEqual(await f.decide({ session: WORKER }), { kind: "not-managed" });
});

test("train PRs require an attributable GitHub target and non-fork head from the registered checkout", async t => {
	const f = fixture(t); f.update("bootstrap", REPO); f.update("train", "on", TRAIN); f.manifest();
	for (const input of [
		{ cwd: f.outside }, { cwd: join(f.home, "not-git") }, { cwd: "" }, { target: undefined },
		{ target: { host: "github.com", slug: "org/other" } }, { target: { host: "git.example.com", slug: REPO } },
	]) assert.deepEqual(await f.decide(input), denied("train-target-unresolved"), JSON.stringify(input));
	for (const head of [undefined, "HEAD", ITEM, `fork:${TRAIN}`, `refs/heads/${TRAIN}`, "${HEAD}"])
		assert.deepEqual(await f.decide({ head }), denied("train-head-mismatch"));
	f.checkouts.get(f.cwd)!.branch = "";
	assert.deepEqual(await f.decide(), denied("train-head-mismatch"));
	f.checkouts.get(f.outside)!.origin = `ssh://git@git.example.com/${REPO}.git`;
	assert.deepEqual(await f.decide({ cwd: f.outside, target: { host: "git.example.com", slug: REPO } }), { kind: "not-managed" });
	f.checkouts.get(f.outside)!.origin = `https://github.com/${REPO}.git`;
	assert.deepEqual(await f.decide({ cwd: f.outside, target: undefined }), denied("train-target-unresolved"));
	f.checkouts.get(f.cwd)!.origin = `${f.origin}\nhttps://github.com/Org/Other.git`;
	assert.deepEqual(await f.decide(), denied("train-target-unresolved"));
});

test("train PR denies missing, stale, ambiguous or unusable candidate evidence", async t => {
	const f = fixture(t); f.update("bootstrap", REPO); f.update("train", "on", TRAIN);
	const unavailable = denied("train-candidate-unavailable");
	assert.deepEqual(await f.decide(), unavailable);
	for (const overrides of [
		{ v: 2 }, { repo: "Org/Other" }, { train: "train_today" }, { state: "shipped" }, { state: "abandoned" },
		{ state: null }, { pr: 42 }, { pr: undefined }, { head: OTHER_SHA }, { head: "not-a-sha" }, { base: {} }, { items: {} },
		{ worktree: "relative" }, { worktree: f.outside }, { worktree: join(f.home, "missing") },
	]) {
		f.manifest(overrides);
		assert.deepEqual(await f.decide(), unavailable, JSON.stringify(overrides));
	}
	const file = f.manifest(); writeFileSync(file, "{malformed");
	assert.deepEqual(await f.decide(), unavailable);
	f.manifest();
	f.refs.delete(TRAIN);
	assert.deepEqual(await f.decide(), unavailable);
	f.refs.set(TRAIN, SHA);
	f.checkouts.get(f.worktree)!.head = OTHER_SHA;
	assert.deepEqual(await f.decide(), unavailable);
	f.checkouts.get(f.worktree)!.head = SHA;
	f.checkouts.get(f.worktree)!.branch = ITEM;
	assert.deepEqual(await f.decide(), unavailable);
	f.checkouts.get(f.worktree)!.branch = TRAIN;
	const other = join(f.home, ".pi/trains/unrelated__repo");
	mkdirSync(other); writeFileSync(join(other, "unrelated.json"), "{malformed");
	allowed(await f.decide());
	const ambiguous = join(f.home, ".pi/trains/ORG__REPO");
	// Case-insensitive filesystems cannot install these competing registrations.
	try { mkdirSync(ambiguous); } catch (e: any) { if (e.code === "EEXIST") return; throw e; }
	assert.deepEqual(await f.decide(), unavailable);
});

test("train PR cannot substitute a model, manifest login, orchestrator or env for actor or store", async t => {
	const f = fixture(t); f.update("bootstrap", REPO); f.update("train", "on", TRAIN);
	const alternate = join(f.home, "override-trains");
	f.env("PI_TRAIN_DIR", alternate); f.env("PI_ORCH_ID", OWNER); f.env("PI_TRAIN_OWNER", OWNER); f.env("PI_CANDIDATE_EXCEPTION", "major");
	f.manifest({ owner: OWNER }, { HOME: f.home, PI_TRAIN_DIR: alternate });
	assert.deepEqual(await f.decide(), denied("train-candidate-unavailable"));
	f.manifest({ owner: OWNER });
	assert.deepEqual(await f.decide({ session: undefined }), denied("train-owner-required"));
	assert.deepEqual(await f.decide({ session: "fresh-child-session", ...{ provider: "other", model: OWNER } }), denied("train-owner-required"));
	assert.deepEqual(await f.decide({ session: WORKER, head: ITEM }), denied("train-owner-required"));
	allowed(await f.decide({ ...{ provider: "other", model: WORKER } }));
});

test("train PR fails closed when protected policy is corrupt or changes during candidate validation", async t => {
	const f = fixture(t); f.update("bootstrap", REPO); f.update("train", "on", TRAIN); f.manifest();
	f.onGit(args => {
		if (args === "rev-parse --verify HEAD^{commit}") f.update("coordinator", WORKER);
	});
	assert.deepEqual(await f.decide(), denied("train-policy-unavailable"));
	f.onGit(undefined);
	allowed(await f.decide({ session: WORKER }));
	writeFileSync(policyPath(), "{broken");
	assert.deepEqual(await f.decide({ session: WORKER }), denied("train-policy-unavailable"));
});

test("train PR reuses only a live exact operator exception; no candidate evidence is needed off the pin", async t => {
	const f = fixture(t); f.update("bootstrap", REPO); f.update("train", "on", TRAIN);
	const request = { session: WORKER, head: ITEM };
	const noOwner = denied("train-owner-required");
	const clock = t.mock.method(Date, "now", () => 100_000);
	f.update("enroll", WORKER, "item", ITEM, "pr-create,push");
	f.update("writer", WORKER, ITEM, "pr-create,push");
	f.update("grant", WORKER, "pr-create", ITEM, "60", "minutes");
	assert.deepEqual(await f.decide(request), noOwner);
	const approve = () => f.update("exception", WORKER, "major", ITEM, "1", "operator reason");
	approve();
	allowed(await f.decide(request), "exception");
	assert.deepEqual(await f.decide({ ...request, session: "different-session" }), noOwner);
	assert.deepEqual(await f.decide({ ...request, head: TRAIN }), noOwner);
	assert.deepEqual(await f.decide({ ...request, cwd: f.outside }), denied("train-target-unresolved"));
	f.refs.delete(ITEM);
	assert.deepEqual(await f.decide(request), noOwner);
	f.refs.set(ITEM, OTHER_SHA);
	clock.mock.mockImplementation(() => 99_999);
	assert.deepEqual(await f.decide(request), noOwner);
	clock.mock.mockImplementation(() => 160_000);
	assert.deepEqual(await f.decide(request), noOwner);
	approve();
	f.onGit(args => { if (args.includes(`refs/heads/${ITEM}`)) clock.mock.mockImplementation(() => 220_000); });
	assert.deepEqual(await f.decide(request), noOwner);
	f.onGit(undefined);
	approve(); f.update("train", "candidate", "train/tomorrow");
	assert.deepEqual(await f.decide(request), noOwner);
	approve(); f.update("revoke", "grants", WORKER);
	assert.deepEqual(await f.decide(request), noOwner);
	approve();
	f.revise(p => { p.forbidden.push(`${REPO}/#${ITEM}`); for (const grant of p.repositories[0].grants) grant.revision = p.revision; });
	assert.deepEqual(await f.decide(request), noOwner);
	f.revise(p => { p.forbidden = []; });
	approve(); f.update("train", "candidate", ITEM);
	approve();
	assert.deepEqual(await f.decide(request), noOwner);
});
