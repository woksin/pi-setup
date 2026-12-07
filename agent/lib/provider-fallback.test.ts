/** provider-fallback: classification, selection, context veto, turn_end switch/notice. Complements model-drift.test.ts (restore/drift flows). */
import assert from "node:assert/strict";
import { afterEach, beforeEach, test, type TestContext } from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, watch, writeFileSync, type WatchListener } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ORIGINAL_ENTRY, restoreManualPin, restoreOriginal, type OriginalEntryData } from "./provider-fallback-state.ts";
import fallbackExtension, { DEFAULT_MAX_CONTEXT_TOKENS_FOR_FALLBACK, fallbackContextLimit, classifyError, equivalentOf, fallbackContextVeto, pinnedProvider, profileAllowlist, selectFallback, sessionLineage, setProcessMainLineage } from "../extensions/provider-fallback.ts";
import { tempDir } from "./test-tmp.ts";

const CONFIG = {
	enabled: true,
	limitPatterns: { anthropic: ["rate_limit_error", "usage limit", "\\b429\\b"], openai: ["insufficient_quota"] },
	unavailablePatterns: { anthropic: ["overloaded_error", "\\b50[023]\\b"] },
	pairs: [["anthropic/a", "openai/b"]] as [string, string][],
	chains: { "anthropic/c": ["openai/b", "kimi/k"] } as Record<string, string[]>,
};
const none = () => false;

test("classifyError: limit vs unavailable vs left-to-pi, per provider, case-insensitive, bad regex ignored", () => {
	assert.equal(classifyError(CONFIG, "anthropic", "HTTP 429 Too Many Requests"), "limit");
	assert.equal(classifyError(CONFIG, "anthropic", "You hit your Usage Limit"), "limit");
	assert.equal(classifyError(CONFIG, "anthropic", '{"type":"rate_limit_error"}'), "limit");
	assert.equal(classifyError(CONFIG, "anthropic", "overloaded_error: try later"), "unavailable");
	assert.equal(classifyError(CONFIG, "anthropic", "503 service unavailable"), "unavailable");
	assert.equal(classifyError(CONFIG, "anthropic", "429 and overloaded_error"), "limit"); // limit wins
	assert.equal(classifyError(CONFIG, "anthropic", "invalid_request_error: bad schema"), undefined);
	assert.equal(classifyError(CONFIG, "anthropic", "ECONNRESET"), undefined);
	assert.equal(classifyError(CONFIG, "openai", "429"), undefined); // patterns are per provider
	assert.equal(classifyError(CONFIG, "openai", "insufficient_quota"), "limit");
	assert.equal(classifyError(CONFIG, "unknown", "429"), undefined);
	assert.equal(classifyError({ limitPatterns: { p: ["("] } }, "p", "429"), undefined);
	assert.equal(classifyError({}, "p", "429"), undefined);
});

test("equivalentOf: pairs are bidirectional; unknown has none", () => {
	assert.equal(equivalentOf(CONFIG, "anthropic/a"), "openai/b");
	assert.equal(equivalentOf(CONFIG, "openai/b"), "anthropic/a");
	assert.equal(equivalentOf(CONFIG, "x/y"), undefined);
	assert.equal(equivalentOf({}, "x/y"), undefined);
});

test("selectFallback: pair equivalent; limited candidate is blocked, not chosen", () => {
	assert.deepEqual(selectFallback(CONFIG, "anthropic/a", undefined, none), { target: "openai/b", blocked: [], chain: false });
	assert.deepEqual(selectFallback(CONFIG, "anthropic/a", undefined, r => r.startsWith("openai/")), { blocked: ["openai/b"], chain: false });
	assert.deepEqual(selectFallback(CONFIG, "x/y", undefined, none), { blocked: [], chain: false }); // no equivalent
});

test("selectFallback: chains take precedence, skip limited providers and the current model, keyed by origin", () => {
	assert.deepEqual(selectFallback(CONFIG, "anthropic/c", undefined, none), { target: "openai/b", blocked: [], chain: true });
	assert.deepEqual(selectFallback(CONFIG, "anthropic/c", undefined, r => r.startsWith("openai/")), { target: "kimi/k", blocked: ["openai/b"], chain: true });
	assert.deepEqual(selectFallback(CONFIG, "anthropic/c", undefined, () => true), { blocked: ["openai/b", "kimi/k"], chain: true });
	assert.equal(selectFallback(CONFIG, "openai/b", "anthropic/c", none).target, "kimi/k"); // on first hop, next entry; origin selects the chain
	assert.equal(selectFallback(CONFIG, "kimi/k", "anthropic/c", none).target, "openai/b");
});

test("auto uses target registry window minus output, capped by main/subagent handoff budget", () => {
	const big = { provider: "openai-codex", id: "gpt-6.1-sol", contextWindow: 1_050_000, maxTokens: 128_000 };
	const small = { ...big, id: "small", contextWindow: 272_000 };
	assert.equal(DEFAULT_MAX_CONTEXT_TOKENS_FOR_FALLBACK, "auto");
	assert.equal(fallbackContextLimit({}, true, big), 400_000);
	assert.equal(fallbackContextLimit({}, false, big), 200_000);
	assert.equal(fallbackContextLimit({}, true, small), 72_000);
	assert.equal(fallbackContextLimit({ fallbackContextRatio: 0.25 }, true, small), 36_000);
	assert.equal(fallbackContextLimit({ maxContextTokensForFallback: 150_000 }, false, small), 150_000);
	assert.equal(fallbackContextVeto({}, true, 400_000, { target: big }), undefined);
	assert.match(fallbackContextVeto({}, true, 450_000, { target: big }) ?? "", /auto: 400k for openai-codex\/gpt-6.1-sol/);
	assert.match(fallbackContextVeto({}, false, 250_000, { target: big }) ?? "", /auto: 200k/);
	assert.match(fallbackContextVeto({}, true, 80_000, { target: small }) ?? "", /auto: 72k.*context_handoff now.*next prompt/);
	assert.equal(fallbackContextVeto({}, true, null), undefined);
	assert.equal(fallbackContextVeto({}, true, undefined), undefined);
	assert.equal(fallbackContextVeto({ maxContextTokensForFallback: 0 }, true, 900_000), undefined);
	assert.match(fallbackContextVeto({ maxContextTokensForFallback: 1000 }, true, 5000) ?? "", /5k > override: 1k/);
});

// ---- turn_end handler ---------------------------------------------------------------------------

const A = { provider: "anthropic", id: "a" };
const B = { provider: "openai", id: "b" };
const C = { provider: "anthropic", id: "c" };
const O = { provider: "anthropic", id: "o" };
const K = { provider: "kimi", id: "k" };
let stateFile: string;
let saved: Record<string, string | undefined>;
const shutdowns: (() => Promise<void>)[] = [];
let dir: string;
beforeEach(() => {
	saved = { c: process.env.PI_PROVIDER_FALLBACK_CONFIG, s: process.env.PI_PROVIDER_FALLBACK_STATE, b: process.env.PI_CONTEXT_BUDGET_CONFIG, bd: process.env.PI_CONTEXT_BUDGET_STATE_DIR };
	dir = tempDir("pfb-");
	stateFile = join(dir, "state.json");
	process.env.PI_PROVIDER_FALLBACK_CONFIG = join(dir, "c.json");
	process.env.PI_PROVIDER_FALLBACK_STATE = stateFile;
	process.env.PI_CONTEXT_BUDGET_CONFIG = join(dir, "budget.json");
	process.env.PI_CONTEXT_BUDGET_STATE_DIR = dir;
	writeFileSync(process.env.PI_CONTEXT_BUDGET_CONFIG, "{}");
	writeConfig(CONFIG);
	writeFileSync(stateFile, "{}");
});
afterEach(async () => {
	for (const shutdown of shutdowns.splice(0)) await shutdown();
	setProcessMainLineage([]);
	rmSync(dir, { recursive: true, force: true });
	for (const [k, v] of [["PI_PROVIDER_FALLBACK_CONFIG", saved.c], ["PI_PROVIDER_FALLBACK_STATE", saved.s], ["PI_CONTEXT_BUDGET_CONFIG", saved.b], ["PI_CONTEXT_BUDGET_STATE_DIR", saved.bd]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});
const writeConfig = (c: object) => writeFileSync(process.env.PI_PROVIDER_FALLBACK_CONFIG!, JSON.stringify(c));

function session(opts: { hasUI?: boolean; tokens?: number; model?: typeof A; target?: { contextWindow: number; maxTokens: number }; gate?: boolean; watch?: Parameters<typeof fallbackExtension>[1] } = {}) {
	const handlers: Record<string, any> = {};
	const commands: Record<string, any> = {};
	const notices: [string, string][] = [];
	const switched: any[] = [];
	const prompts: string[] = [];
	const messages: any[] = [];
	const sent: { message: any; options: any }[] = [];
	const widgets: [string, string[] | undefined][] = [];
	const appended: any[] = [];
	const gates: (() => void)[] = [];
	const ctx: any = {
		isIdle: () => true,
		hasPendingMessages: () => false,
		hasUI: opts.hasUI ?? false,
		model: opts.model ?? A,
		ui: { notify: (t: string, ty: string) => notices.push([t, ty]), setWidget: (k: string, l: string[] | undefined) => widgets.push([k, l]) },
		sessionManager: {
			getBranch: () => [
				...messages.map(message => ({ type: "message", message })),
				...appended.map(a => ({ type: "custom", customType: a.type, data: a.data })),
			],
			getSessionId: () => "sid",
			getLeafId: () => String(messages.length),
		},
		getContextUsage: () => (opts.tokens === undefined ? undefined : { tokens: opts.tokens }),
		modelRegistry: { find: (p: string, id: string) => [A, C, K, opts.target ? { ...B, ...opts.target } : B].find(m => m.provider === p && m.id === id) },
	};
	const pi: any = {
		on: (name: string, h: any) => { handlers[name] = h; },
		registerCommand: (name: "provider-restore", command: any) => { commands[name] = command; },
		sendUserMessage: (text: string) => { prompts.push(text); },
		sendMessage: (message: any, options: any) => { sent.push({ message, options }); },
		appendEntry: (type: typeof ORIGINAL_ENTRY, data: OriginalEntryData) => { appended.push({ type, data }); },
		getThinkingLevel: () => "off",
		setThinkingLevel: () => {},
		setModel: async (m: any) => {
			switched.push(m);
			if (opts.gate) await new Promise<void>(resolve => gates.push(resolve));
			ctx.model = m;
			await handlers.model_select?.({ source: "set", model: m }, ctx);
			return true;
		},
	};
	fallbackExtension(pi, opts.watch);
	shutdowns.push(() => handlers.session_shutdown({}, ctx));
	const fire = (errorMessage: string | undefined, over: object = {}) => handlers.turn_end({
		message: { role: "assistant", stopReason: "error", errorMessage, provider: "anthropic", model: "a", ...over },
		entries: [{ type: "message", id: "m0" }],
		messageEntryId: "m1",
	}, ctx);
	return { fire, notices, switched, prompts, ctx, widgets, appended, gates, messages, sent, handlers,
		project: () => handlers.context({ messages }, ctx),
		select: (model: { provider: string; id: string }, source = "set") => { ctx.model = model; return handlers.model_select({ source, model }, ctx); },
		restore: (args = "") => commands["provider-restore"].handler(args, ctx),
		boundary: (name = "turn_start", event = {}) => handlers[name](event, ctx),
	};
}
const marks = () => JSON.parse(readFileSync(stateFile, "utf8"));

function recoveryClock(t: TestContext) {
	t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: Date.now() });
	return async (ms = 60_000) => {
		t.mock.timers.tick(ms);
		t.mock.timers.tick(100);
		await new Promise<void>(resolve => setImmediate(resolve));
	};
}

function broadcastRestore(provider = "anthropic") {
	writeFileSync(stateFile, "{}");
	writeFileSync(join(stateFile, "..", ".provider-restore.json"), JSON.stringify({ [provider]: Date.now() + 1 }));
}

test("stalled idle main session restores and resumes once on a broadcast epoch, even with expiry restore off", async t => {
	const poll = recoveryClock(t);
	writeConfig({ ...CONFIG, restoreWhenExpired: false });
	const s = session({ hasUI: true });
	await s.fire("429");
	broadcastRestore();
	await poll();
	assert.deepEqual(s.switched, [B, A]);
	assert.deepEqual(s.prompts, ["Provider limits have lifted (anthropic). Continue where you stopped."]);
	await poll();
	assert.equal(s.prompts.length, 1);
});

test("limit expiry resumes once and a fresh limit episode can resume again", async t => {
	const poll = recoveryClock(t);
	writeConfig({ ...CONFIG, defaultLimitMinutes: 1 });
	const s = session({ hasUI: true });
	await s.fire("429");
	const firstSince = marks()["anthropic/a"].since;
	await poll();
	assert.deepEqual(s.switched, [B, A]);
	assert.equal(s.prompts.length, 1);
	await s.fire("429");
	assert.ok(marks()["anthropic/a"].since > firstSince);
	await poll();
	await poll();
	assert.equal(s.prompts.length, 2);
});

test("a capped legacy reset expires on the stall poll and the next 429 falls back again", async t => {
	const poll = recoveryClock(t);
	const s = session({ hasUI: true });
	await s.fire("429");
	assert.deepEqual(s.switched, [B]);
	const before = { since: Date.now() - 181 * 60_000, until: Date.now() + 4 * 86_400_000 };
	writeFileSync(stateFile, JSON.stringify({ "anthropic/a": before }));
	await poll();
	assert.deepEqual(s.switched, [B, A]);
	await s.fire("429");
	const mark = marks()["anthropic/a"];
	assert.equal(mark.since, Date.now());
	assert.ok(mark.until < before.until);
	assert.deepEqual(s.switched, [B, A, B]);
});

test("busy sessions neither restore nor resume; recovery waits for idle", async t => {
	const poll = recoveryClock(t);
	const s = session({ hasUI: true });
	await s.fire("429");
	s.ctx.isIdle = () => false;
	broadcastRestore();
	await poll();
	assert.deepEqual(s.switched, [B]);
	assert.deepEqual(s.prompts, []);
	s.ctx.isIdle = () => true;
	await poll();
	assert.equal(s.prompts.length, 1);
});

test("normal final turn, user input and a new prompt each invalidate a previous stall", async t => {
	const poll = recoveryClock(t);
	for (const invalidate of [
		(s: ReturnType<typeof session>) => s.fire(undefined, { stopReason: "stop" }),
		(s: ReturnType<typeof session>) => s.boundary("input"),
		(s: ReturnType<typeof session>) => s.boundary("before_agent_start"),
	]) {
		const s = session({ hasUI: true });
		await s.fire("429");
		await invalidate(s);
		broadcastRestore();
		await poll();
		assert.deepEqual(s.prompts, []);
	}
});

test("resumeAfterLimit false, disabled config, unavailable errors and subagents never resume", async t => {
	const poll = recoveryClock(t);
	for (const variant of ["off", "disabled", "unavailable", "headless", "subagent"]) {
		writeConfig({ ...CONFIG, resumeAfterLimit: variant !== "off" });
		const s = session({ hasUI: variant !== "headless" });
		if (variant === "subagent") {
			s.ctx.sessionManager = { getSessionId: () => "child" };
			mkdirSync(join(process.env.PI_CONTEXT_BUDGET_STATE_DIR!, "status"), { recursive: true });
			writeFileSync(join(process.env.PI_CONTEXT_BUDGET_STATE_DIR!, "status", "child.json"), JSON.stringify({ pid: process.pid, role: "subagent" }));
		}
		await s.fire(variant === "unavailable" ? "overloaded_error" : "429");
		if (variant === "disabled") writeConfig({ ...CONFIG, enabled: false });
		broadcastRestore();
		await poll();
		assert.deepEqual(s.prompts, [], variant);
	}
});

test("fresh live mark wins over a restore epoch", async t => {
	const poll = recoveryClock(t);
	const s = session({ hasUI: true });
	await s.fire("429");
	broadcastRestore();
	writeFileSync(stateFile, JSON.stringify({ anthropic: { since: Date.now() + 2, until: Date.now() + 120_000 } }));
	await poll();
	assert.deepEqual(s.prompts, []);
	assert.deepEqual(s.switched, [B]);
});

test("input during asynchronous restoration cancels the pending resume", async t => {
	const poll = recoveryClock(t);
	const s = session({ hasUI: true });
	await s.fire("429");
	let idleChecks = 0;
	s.ctx.isIdle = () => {
		if (++idleChecks === 1) void s.boundary("input");
		return true;
	};
	broadcastRestore();
	await poll();
	assert.deepEqual(s.prompts, []);
});

test("shutdown closes the directory watch and cancels fallback and debounced checks", async t => {
	const poll = recoveryClock(t);
	const sample = watch(join(stateFile, ".."));
	const watcherPrototype = Object.getPrototypeOf(sample);
	sample.close();
	const close = t.mock.method(watcherPrototype, "close");
	const s = session({ hasUI: true });
	await s.fire("429");
	assert.equal(close.mock.callCount(), 0);
	broadcastRestore();
	await s.boundary("agent_settled"); // Arms the debounce as well as the slow fallback timer.
	await s.boundary("session_shutdown");
	await poll();
	assert.equal(close.mock.callCount(), 1);
	assert.deepEqual(s.prompts, []);
});

test("directory watcher notices atomic limit removal without waiting for the slow timer", async t => {
	const poll = recoveryClock(t);
	let change: WatchListener<string> | undefined;
	const watcher = { on: t.mock.fn(), unref: t.mock.fn(), close: t.mock.fn() };
	const s = session({ hasUI: true, watch: (directory, listener) => {
		assert.equal(directory, join(stateFile, ".."));
		change = listener;
		return watcher;
	} });
	await s.fire("429");
	writeFileSync(`${stateFile}.tmp`, "{}");
	renameSync(`${stateFile}.tmp`, stateFile);
	assert.ok(change, "directory watch registered");
	assert.deepEqual(s.prompts, []);
	const before = Date.now();
	change("rename", "state.json");
	assert.deepEqual(s.prompts, []); // The event still goes through the production debounce.
	await poll(0); // Only the 100 ms debounce fires, not the 60 s fallback timer.
	assert.equal(Date.now() - before, 100);
	assert.deepEqual(s.switched, [B, A]);
	assert.equal(s.prompts.length, 1);
});

test("provider-restore clears only the named mark and immediately restores despite disabled expiry restore", async () => {
	writeConfig({ ...CONFIG, restoreWhenExpired: false });
	const s = session();
	await s.fire("429");
	writeFileSync(stateFile, JSON.stringify({ ...marks(), kimi: { until: Date.now() + 60_000, since: 0 } }));
	await s.restore("anthropic");
	assert.deepEqual(Object.keys(marks()), ["kimi"]);
	assert.deepEqual(s.switched, [B, A]);
	assert.match(s.notices.at(-2)![0], /restore requested/);
	await s.restore();
	assert.deepEqual(marks(), {});
});

test("broadcast is consumed by another session at either boundary, once, but not a fallback-original session", async () => {
	writeConfig({ ...CONFIG, restoreWhenExpired: false });
	const sender = session();
	const receiver = session();
	const nativeFallback = session({ model: B });
	await sender.fire("429");
	await receiver.boundary("before_agent_start");
	assert.deepEqual(receiver.switched, [B]);
	await sender.restore("--all");
	await receiver.boundary();
	await receiver.boundary();
	await nativeFallback.boundary();
	assert.deepEqual(receiver.switched, [B, A]);
	assert.deepEqual(nativeFallback.switched, []);
	const first = JSON.parse(readFileSync(join(join(stateFile, ".."), ".provider-restore.json"), "utf8"))["*"];
	await sender.restore("--all");
	const second = JSON.parse(readFileSync(join(join(stateFile, ".."), ".provider-restore.json"), "utf8"))["*"];
	assert.ok(second > first);
});

test("broadcast cannot override a fresh real limit and restored providers still fall back on failure", async () => {
	writeConfig({ ...CONFIG, restoreWhenExpired: false });
	const sender = session();
	const receiver = session();
	await sender.fire("429");
	await receiver.boundary("before_agent_start");
	await sender.restore("anthropic --all");
	await sender.fire("429");
	await receiver.boundary();
	assert.deepEqual(sender.switched, [B, A, B]);
	assert.deepEqual(receiver.switched, [B]);
	assert.ok(marks()["anthropic/a"]);
});

test("named broadcasts leave other originals and manual model choices alone", async () => {
	const s = session();
	await s.fire("429");
	await s.restore("kimi --all");
	await s.boundary();
	assert.deepEqual(s.switched, [B]);
	s.ctx.model = { provider: "kimi", id: "k" };
	await s.restore("anthropic");
	assert.deepEqual(s.switched, [B]);
});

test("turn_end limit: marks provider, switches to equivalent, drops failed attempt, records notice", async () => {
	const s = session();
	const r = await s.fire("429 rate_limit_error");
	assert.deepEqual(s.switched, [B]);
	assert.ok(marks()["anthropic/a"].until > Date.now() + 59 * 60_000); // default 60 min
	assert.match(s.notices[0][0], /^provider-fallback: anthropic\/a hit a usage\/rate limit \(~\d+ (min|h)\); continuing on openai\/b \(auto: 200k for openai\/b\)\.$/);
	assert.equal(s.notices[0][1], "warning");
	assert.deepEqual(r.entries.at(-2), { type: "context_edit", targetId: "m1", replacement: null });
	assert.equal(r.entries.at(-1).customType, "provider-fallback");
	assert.equal(r.entries.at(-1).data.to, "openai/b");
	assert.equal(r.entries.length, 3);
});

test("turn_end: reset time in the error text sets the mark; unavailable uses a short mark and different wording", async () => {
	const s = session();
	await s.fire("usage limit reached, try again in 2 hours");
	const until = marks().anthropic.until;
	assert.ok(until > Date.now() + 119 * 60_000 && until < Date.now() + 121 * 60_000);
	writeFileSync(stateFile, "{}");
	const u = session();
	await u.fire("overloaded_error");
	assert.match(u.notices[0][0], /anthropic\/a is unavailable \(~10 min\); continuing on openai\/b/);
});

for (const { error, maxLimitMinutes, minutes } of [
	{ error: "usage limit reached, try again in ~8591 min", maxLimitMinutes: undefined, minutes: 180 },
	{ error: "usage limit reached, try again in 2 hours", maxLimitMinutes: 30, minutes: 30 },
	{ error: "usage limit reached, retry after 10s", maxLimitMinutes: 0.5, minutes: 0.5 },
]) {
	test(`turn_end: caps the reset from error text at ${minutes} minutes`, async () => {
		writeConfig({ ...CONFIG, maxLimitMinutes });
		const s = session();
		await s.fire(error);
		const { since, until } = marks().anthropic;
		assert.equal(until - since, minutes * 60_000);
	});
}

test("turn_end: caps a 429 response reset header days away", async () => {
	const s = session();
	await s.handlers.after_provider_response({
		status: 429,
		headers: { "anthropic-ratelimit-unified-reset": String(Math.floor(Date.now() / 1000) + 4 * 86_400) },
	}, s.ctx);
	await s.fire("429");
	const { since, until } = marks()["anthropic/a"];
	assert.equal(until - since, 180 * 60_000);
});

test("turn_end: non-limit errors, non-error turns and non-assistant messages are left to pi", async () => {
	const s = session();
	assert.equal(await s.fire("invalid_request_error"), undefined);
	assert.equal(await s.fire(undefined), undefined);
	assert.equal(await s.fire("429", { stopReason: "stop" }), undefined);
	assert.equal(await s.fire("429", { role: "user" }), undefined);
	assert.equal(s.switched.length, 0);
	assert.deepEqual(marks(), {});
});

test("turn_end: disabled config does nothing", async () => {
	writeConfig({ ...CONFIG, enabled: false });
	const s = session();
	assert.equal(await s.fire("429"), undefined);
	assert.equal(s.switched.length, 0);
});

test("turn_end: no equivalent → error notice, no switch", async () => {
	const s = session();
	const r = await s.fire("429", { provider: "anthropic", model: "zzz" });
	assert.equal(s.switched.length, 0);
	assert.match(s.notices[0][0], /anthropic\/zzz hit a usage\/rate limit and has no configured equivalent\./);
	assert.equal(s.notices[0][1], "error");
	assert.equal(r.entries.at(-1).type, "custom_message");
});

test("turn_end: both providers limited → not switching, names both", async () => {
	writeFileSync(stateFile, JSON.stringify({ openai: { until: Date.now() + 3_600_000, since: Date.now() } }));
	const s = session();
	await s.fire("429");
	assert.equal(s.switched.length, 0);
	assert.match(s.notices[0][0], /both providers are limited — anthropic \(.*\) and openai \(.*\)\. Not switching/);
});

test("turn_end: chain with every fallback limited → error notice listing them", async () => {
	writeFileSync(stateFile, JSON.stringify({ openai: { until: Date.now() + 3_600_000, since: 0 }, kimi: { until: Date.now() + 3_600_000, since: 0 } }));
	const s = session({ model: { provider: "anthropic", id: "c" } });
	await s.fire("429", { model: "c" });
	assert.equal(s.switched.length, 0);
	assert.match(s.notices[0][0], /every fallback is limited — openai\/b \(.*\), kimi\/k \(.*\)\. Not switching/);
});

test("over-limit notice requests handoff now, then switches at the next recovered prompt", async () => {
	const main = session({ hasUI: true, tokens: 200_000, target: { contextWindow: 272_000, maxTokens: 128_000 } });
	const result = await main.fire("429");
	assert.equal(main.switched.length, 0);
	assert.ok(marks()["anthropic/a"]);
	assert.match(main.notices[0][0], /fallback deferred: context 200k > auto: 72k for openai\/b/);
	assert.match(result.entries.at(-1).content, /context_handoff now.*next prompt/);
	main.ctx.getContextUsage = () => ({ tokens: 50_000 });
	await main.boundary("before_agent_start");
	assert.equal(main.switched.at(-1).id, B.id);
	assert.match(main.notices.at(-1)![0], /auto: 72k for openai\/b/);
	writeFileSync(stateFile, "{}");
	const headless = session({ hasUI: false, tokens: 250_000 });
	await headless.fire("429");
	assert.equal(headless.switched.length, 0);
	assert.match(headless.notices[0][0], /auto: 200k.*context_handoff now/);
});

test("context-budget config, per-current-model threshold and live session role are honored", async () => {
	writeFileSync(process.env.PI_CONTEXT_BUDGET_CONFIG!, JSON.stringify({ main: { handoff: 90_000 }, subagent: { handoff: 60_000 }, models: { "anthropic/a": { main: { handoff: 80_000 } } } }));
	const main = session({ hasUI: true, tokens: 85_000 });
	await main.fire("429");
	assert.match(main.notices[0][0], /auto: 80k/);
	const sub = session({ hasUI: false, tokens: 65_000 });
	await sub.fire("429");
	assert.match(sub.notices[0][0], /auto: 60k/);
	mkdirSync(join(process.env.PI_CONTEXT_BUDGET_STATE_DIR!, "status"));
	writeFileSync(join(process.env.PI_CONTEXT_BUDGET_STATE_DIR!, "status", "test-session.json"), JSON.stringify({ pid: process.pid, role: "main" }));
	const headlessMain = session({ hasUI: false, tokens: 85_000 });
	headlessMain.ctx.sessionManager = { getSessionId: () => "test-session" };
	await headlessMain.fire("429");
	assert.match(headlessMain.notices[0][0], /auto: 80k/);
});

test("numeric override allows a context larger than target auto allowance", async () => {
	writeConfig({ ...CONFIG, maxContextTokensForFallback: 100_000 });
	const s = session({ hasUI: true, tokens: 85_000, target: { contextWindow: 272_000, maxTokens: 128_000 } });
	await s.fire("429");
	assert.equal(s.switched.length, 1);
	assert.match(s.notices[0][0], /override: 100k/);
});

test("turn_end: per-prompt cap (default 2) stops further switches", async () => {
	writeConfig({ ...CONFIG, maxFallbacksPerPrompt: 1 });
	const s = session();
	await s.fire("429");
	assert.equal(s.switched.length, 1);
	writeFileSync(stateFile, "{}"); // pretend marks cleared so only the cap stops us
	const second = await s.fire("429", { provider: "openai", model: "b" });
	assert.equal(second, undefined); // openai has no limit pattern for "429"
	const third = await s.fire("insufficient_quota", { provider: "openai", model: "b" });
	assert.equal(s.switched.length, 1);
	assert.match(s.notices.at(-1)![0], /per-prompt fallback cap was reached\. Not switching\./);
	assert.equal(third.entries.at(-1).type, "custom_message");
});

// ---- #54: manual selection, model-scoped marks, widget, restore while busy ------------------------

const hour = () => Date.now() + 3_600_000;
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

test("manual select clears blocking marks, pins the model through later marks and reload, forgets the original; a real limit still falls back", async () => {
	const s = session({ hasUI: true });
	await s.boundary("session_start");
	await s.fire("429");
	assert.deepEqual(s.switched, [B]);
	writeFileSync(stateFile, JSON.stringify({ anthropic: { until: hour(), since: 0 }, "anthropic/a": { until: hour(), since: 0 }, kimi: { until: hour(), since: 0 } }));
	await s.select(A);
	assert.deepEqual(Object.keys(marks()), ["kimi"]);
	assert.deepEqual(s.appended.at(-1).data.manualRef, "anthropic/a");
	assert.equal(s.appended.at(-1).data.originalRef, null);
	assert.equal(s.widgets.at(-1)![1], undefined);
	await s.boundary("before_agent_start");
	assert.deepEqual(s.switched, [B]);
	writeFileSync(stateFile, JSON.stringify({ "anthropic/a": { until: hour(), since: Date.now() } })); // a mark written afterwards (another session)
	await s.boundary("before_agent_start");
	await s.boundary("session_start"); // /reload: the pin comes back from the persisted entry
	await s.boundary("before_agent_start");
	assert.deepEqual(s.switched, [B]);
	assert.equal(s.ctx.model, A);
	await s.fire("429"); // this session's own real limit still moves it
	assert.deepEqual(s.switched, [B, B]);
});

test("headless preempt records the fallback trigger and destination before the first request", async () => {
	const s = session({ hasUI: false });
	writeFileSync(stateFile, JSON.stringify({ "anthropic/a": { until: hour(), since: 0 } }));
	await s.boundary("session_start");
	assert.deepEqual(s.switched, [B]);
	const entry = s.appended.find(a => a.type === "provider-fallback");
	assert.ok(entry);
	assert.equal(entry.data.from, "anthropic/a");
	assert.equal(entry.data.to, "openai/b");
	assert.ok(entry.data.until > Date.now());
	assert.equal(entry.data.text, s.notices.at(-1)![0]);
});

test("subagent (no UI) model_select never clears shared marks", async () => {
	const s = session({ hasUI: false });
	writeFileSync(stateFile, JSON.stringify({ "anthropic/a": { until: hour(), since: 0 } }));
	await s.select(A);
	assert.ok(marks()["anthropic/a"]);
});

test("a Sonnet rate_limit_error marks only that model; a usage-limit error marks the account", async () => {
	writeConfig({ ...CONFIG, pairs: [...CONFIG.pairs, ["anthropic/o", "openai/b"]] });
	const sonnet = session({ model: C });
	await sonnet.fire("rate_limit_error", { model: "c" });
	assert.deepEqual(Object.keys(marks()), ["anthropic/c"]);
	assert.equal(marks()["anthropic/c"].scope, "model");
	const opus = session({ model: O, hasUI: true });
	await opus.boundary("before_agent_start");
	assert.deepEqual(opus.switched, []);
	await sonnet.fire("You hit your usage limit", { model: "c" });
	assert.ok(marks().anthropic);
	assert.equal(marks().anthropic.scope, "account");
	await opus.boundary("before_agent_start");
	assert.deepEqual(opus.switched, [B]);
});

test("legacy marks: a plain rate limit naming a model blocks only that model; others stay provider-wide", async () => {
	writeConfig({ ...CONFIG, pairs: [...CONFIG.pairs, ["anthropic/o", "openai/b"]] });
	writeFileSync(stateFile, JSON.stringify({ anthropic: { until: hour(), since: 0, model: "anthropic/a", reason: "429 rate_limit_error" } }));
	const opus = session({ model: O, hasUI: true });
	await opus.boundary("before_agent_start");
	assert.deepEqual(opus.switched, []);
	const sonnet = session({ model: A, hasUI: true });
	await sonnet.boundary("before_agent_start");
	assert.deepEqual(sonnet.switched, [B]);
	for (const legacy of [{ model: "anthropic/a", reason: "overloaded_error 529" }, { reason: "429" }, { model: "anthropic/a", reason: "usage limit 429" }]) {
		writeFileSync(stateFile, JSON.stringify({ anthropic: { until: hour(), since: 0, ...legacy } }));
		const o = session({ model: O, hasUI: true });
		await o.boundary("before_agent_start");
		assert.deepEqual(o.switched, [B], JSON.stringify(legacy));
	}
});

test("a success after turn_start clears older marks of that model and account only, never a fresher or sibling one", async () => {
	const old = { until: hour(), since: Date.now() - 10_000 };
	writeFileSync(stateFile, JSON.stringify({ anthropic: { ...old, scope: "account" }, "anthropic/a": old, "anthropic/c": old }));
	const s = session();
	await s.boundary("turn_start");
	await s.fire(undefined, { stopReason: "stop" });
	assert.deepEqual(Object.keys(marks()), ["anthropic/c"]);
	writeFileSync(stateFile, JSON.stringify({ "anthropic/a": old }));
	await s.boundary("turn_start");
	writeFileSync(stateFile, JSON.stringify({ "anthropic/a": { until: hour(), since: Date.now() + 5 } })); // another session's fresh 429 meanwhile
	await s.fire(undefined, { stopReason: "stop" });
	assert.ok(marks()["anthropic/a"]);
	await s.fire(undefined, { stopReason: "stop" }); // no turn_start since: nothing is proven
	assert.ok(marks()["anthropic/a"]);
});

test("limit error from a request started before the manual pick records the mark but does not switch; a fresh one does", async () => {
	const s = session({ hasUI: true });
	await s.boundary("session_start");
	await s.boundary("turn_start");
	await s.select(A);
	await s.fire("429");
	assert.deepEqual(s.switched, []);
	assert.ok(marks()["anthropic/a"]);
	assert.match(s.notices.at(-1)![0], /before your model selection; not switching/);
	await s.boundary("turn_start");
	await s.fire("429");
	assert.deepEqual(s.switched, [B]);
});

test("manual pick while our switch is in flight leaves the user's model selected and cancels queued switches; a fresh 429 still falls back", async () => {
	const s = session({ hasUI: true, gate: true });
	await s.boundary("session_start");
	await s.boundary("turn_start");
	const first = s.fire("429");
	const second = s.fire("429", { model: "c" });
	await settle();
	assert.equal(s.gates.length, 1); // switches are serialized
	await s.select(K); // the user picks while our switch is in flight
	s.gates.shift()!();
	await settle();
	assert.equal(s.gates.length, 1); // the undo setModel (back to the user's model) is gated like any switch
	await s.select(A); // another pick while the undo is in flight also wins
	s.gates.shift()!();
	await settle();
	assert.equal(s.gates.length, 1);
	s.gates.shift()!();
	await first;
	await second; // queued switch was cancelled, never reached setModel
	assert.equal(s.gates.length, 0);
	assert.equal(s.ctx.model, A);
	assert.deepEqual(s.switched.map((m: any) => m.id), ["b", "k", "a"]);
	assert.deepEqual(s.appended.filter(a => a.data.manualRef).map(a => a.data.manualRef), ["kimi/k", "anthropic/a"]);
	assert.equal(s.appended.filter(a => typeof a.data.originalRef === "string").length, 0);
	// a request started after the pick (on the user's model) hitting a limit is fresh: it falls back
	writeFileSync(stateFile, "{}");
	const p = session({ hasUI: true, gate: true });
	await p.boundary("session_start");
	await p.boundary("turn_start");
	const cancelled = p.fire("429");
	await settle();
	await p.select(A);
	p.gates.shift()!();
	await settle();
	p.gates.shift()!();
	await cancelled;
	await p.boundary("before_agent_start"); // new prompt resets the per-prompt cap
	await p.boundary("turn_start");
	const fresh = p.fire("429");
	await settle();
	assert.equal(p.gates.length, 1);
	p.gates.shift()!();
	await fresh;
	assert.equal(p.ctx.model, B);
});

test("widget shows reason, expiry and both undo commands while fallback holds; restore, manual select and shutdown clear it", async () => {
	const s = session({ hasUI: true });
	await s.boundary("session_start");
	await s.fire("429");
	const [key, lines] = s.widgets.at(-1)!;
	assert.equal(key, "provider-fallback");
	assert.match(lines![0], /on openai\/b instead of anthropic\/a — anthropic\/a limited until \d.* \(until .*\)/);
	assert.equal(lines![1], "undo: /provider-restore anthropic · shell: provider-restore anthropic");
	assert.equal(lines!.length, 2);
	await s.restore("anthropic");
	assert.equal(s.widgets.at(-1)![1], undefined);
	await s.fire("429");
	assert.ok(s.widgets.at(-1)![1]);
	await s.select(K);
	assert.equal(s.widgets.at(-1)![1], undefined);
	await s.boundary("input");
	await s.boundary("before_agent_start"); // new prompt: per-prompt cap resets
	await s.fire("429", { model: "c" });
	assert.ok(s.widgets.at(-1)![1]);
	await s.boundary("session_shutdown");
	assert.equal(s.widgets.at(-1)![1], undefined);
});

test("stale hint appears once the extension files on disk differ from the loaded copy", async () => {
	const dir = mkdtempSync(join(tmpdir(), "pfa-"));
	const previous = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = dir;
	try {
		mkdirSync(join(dir, "extensions"));
		mkdirSync(join(dir, "lib"));
		const files = ["extensions/provider-fallback.ts", "lib/provider-limit-marks.ts", "lib/provider-fallback-status.ts", "lib/provider-fallback-state.ts"].map(f => join(dir, f));
		for (const file of files) writeFileSync(file, "v1");
		const s = session({ hasUI: true });
		await s.boundary("session_start");
		await s.fire("429");
		assert.equal(s.widgets.at(-1)![1]!.length, 2);
		writeFileSync(files[0], "version two");
		await s.boundary("before_agent_start");
		assert.equal(s.widgets.at(-1)![1]!.length, 3);
		assert.match(s.widgets.at(-1)![1]![2], /changed on disk since this session loaded it: \/reload when idle/);
	} finally {
		if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR; else process.env.PI_CODING_AGENT_DIR = previous;
		rmSync(dir, { recursive: true, force: true });
	}
});

test("/provider-restore works while the session is busy; a CLI broadcast while busy applies at the next turn_start", async () => {
	const s = session({ hasUI: true });
	await s.fire("429");
	s.ctx.isIdle = () => false;
	await s.restore("anthropic");
	assert.deepEqual(s.switched, [B, A]);
	const receiver = session({ hasUI: true });
	await receiver.fire("429");
	receiver.ctx.isIdle = () => false;
	broadcastRestore();
	await receiver.boundary("turn_start");
	assert.deepEqual(receiver.switched, [B, A]);
});

test("restoreManualPin returns the pin only from the latest persisted entry", () => {
	const entry = (data: object) => ({ type: "custom", customType: ORIGINAL_ENTRY, data });
	assert.equal(restoreManualPin([entry({ originalRef: null, manualRef: "anthropic/a" })]), "anthropic/a");
	assert.equal(restoreManualPin([entry({ originalRef: null, manualRef: "anthropic/a" }), entry({ originalRef: "anthropic/a", destination: "openai/b" })]), undefined);
	assert.equal(restoreManualPin([entry({ originalRef: null })]), undefined);
	assert.equal(restoreManualPin([{ type: "message" }]), undefined);
	assert.equal(restoreOriginal([entry({ originalRef: "anthropic/a", until: 5 })])?.until, 5);
});

const PINNED = "0badc0de-0000-4000-8000-000000000001";

test("selectFallback: a provider pin keeps only same-provider candidates", () => {
	assert.deepEqual(selectFallback(CONFIG, "anthropic/a", undefined, none, "anthropic"), { blocked: [], chain: false });
	assert.equal(selectFallback(CONFIG, "anthropic/c", undefined, none, "kimi").target, "kimi/k");
	assert.equal(selectFallback(CONFIG, "anthropic/a", undefined, none, "openai").target, "openai/b");
});

test("sessionLineage and pinnedProvider: own id, spawner chain from headers or file names, prefix pins of 8+ chars", () => {
	const headers: Record<string, { id?: string; parentSession?: string }> = { "/s/p.jsonl": { id: "parent-id", parentSession: "/s/2026_" + PINNED + ".jsonl" } };
	const lineage = sessionLineage({ getSessionId: () => "child", getHeader: () => ({ id: "child", parentSession: "/s/p.jsonl" }) }, f => headers[f]);
	assert.deepEqual(lineage, ["child", "parent-id", PINNED]);
	assert.deepEqual(sessionLineage(undefined), []);
	assert.equal(pinnedProvider({ providerPins: { [PINNED.slice(0, 8)]: "openai" } }, lineage), "openai");
	assert.equal(pinnedProvider({ providerPins: { "01a1": "openai" } }, lineage), undefined); // prefix too short
	assert.equal(pinnedProvider({}, lineage), undefined);
});

function pinnedSession(provider: string, header?: { parentSession?: string }) {
	writeConfig({ ...CONFIG, providerPins: { [PINNED]: provider } });
	const s = session();
	s.ctx.sessionManager.getSessionId = () => (header ? "child-session" : PINNED);
	s.ctx.sessionManager.getHeader = () => ({ id: "x", ...header });
	return s;
}

test("pinned session: a limit records the mark but never switches provider; it waits instead", async () => {
	const s = pinnedSession("anthropic");
	await s.boundary("session_start");
	await s.fire("429 rate_limit_error");
	assert.equal(s.switched.length, 0);
	assert.ok(marks()["anthropic/a"]);
	assert.match(s.notices.at(-1)![0], /pinned to anthropic \(providerPins\), so it waits for the limit to clear/);
	writeFileSync(stateFile, JSON.stringify({ "anthropic/a": { until: hour(), since: 0 } }));
	await s.boundary("before_agent_start"); // no pre-emptive move either
	assert.equal(s.switched.length, 0);
});

function writeActiveProfile(contents?: string): string {
	const profiles = join(dir, "profiles");
	mkdirSync(join(profiles, "solo"), { recursive: true });
	writeFileSync(join(profiles, "ACTIVE"), "solo\n");
	if (contents !== undefined) writeFileSync(join(profiles, "solo", "profile.json"), contents);
	return profiles;
}

const ANTHROPIC_ONLY = JSON.stringify({ uses: ["anthropic"] });

test("a single-provider profile records the limit and waits instead of falling back across providers", async () => {
	writeActiveProfile(ANTHROPIC_ONLY);
	const s = session();
	await s.fire("429");
	assert.ok(marks()["anthropic/a"]);
	assert.deepEqual(s.switched, []);
	const [text, level] = s.notices.at(-1)!;
	assert.equal(level, "warning");
	assert.match(text, /profile solo allows only anthropic/);
});

test("a single-provider profile does not preempt across providers on an existing mark", async () => {
	writeActiveProfile(ANTHROPIC_ONLY);
	writeFileSync(stateFile, JSON.stringify({ "anthropic/a": { until: hour(), since: 0 } }));
	const s = session();
	await s.boundary("before_agent_start");
	await s.boundary("turn_start");
	assert.deepEqual(s.switched, []);
});

test("a newly disallowed original is forgotten rather than restored", async () => {
	const s = session();
	await s.fire("429");
	assert.deepEqual(s.switched, [B]);
	writeActiveProfile(JSON.stringify({ uses: ["openai"] }));
	writeFileSync(stateFile, "{}");
	await s.boundary("before_agent_start");
	assert.deepEqual(s.switched, [B]);
	writeActiveProfile(JSON.stringify({ uses: ["anthropic", "openai"] }));
	await s.boundary("before_agent_start");
	assert.deepEqual(s.switched, [B]);
});

for (const [profile, contents] of [
	["both providers allowed", '{"uses":["anthropic","openai"]}'],
	["no active profile", undefined],
	["missing profile.json", null],
	["malformed profile.json", "{"],
	["invalid uses", '{"uses":["anthropic",9]}'],
] as const) {
	test(`fallback can switch to its equivalent with ${profile}`, async () => {
		if (contents !== undefined) writeActiveProfile(contents ?? undefined);
		const s = session();
		await s.fire("429");
		assert.deepEqual(s.switched, [B]);
	});
}

test("a provider pin takes precedence over the active profile", async () => {
	writeActiveProfile(ANTHROPIC_ONLY);
	const s = pinnedSession("openai");
	await s.boundary("session_start");
	await s.fire("429");
	assert.deepEqual(s.switched, [B]);
});

test("a single-provider profile can fall back to a model on the same provider", async () => {
	writeActiveProfile(ANTHROPIC_ONLY);
	writeConfig({ ...CONFIG, chains: { "anthropic/a": ["openai/b", "anthropic/c"] } });
	const s = session();
	await s.fire("429");
	assert.deepEqual(s.switched, [C]);
});

test("profileAllowlist requires an active profile with a non-empty list of provider names", () => {
	const profiles = writeActiveProfile(ANTHROPIC_ONLY);
	assert.deepEqual(profileAllowlist(profiles), { profile: "solo", providers: ["anthropic"] });
	for (const uses of [undefined, "anthropic", [], [""], [" "], ["anthropic", null]]) {
		writeActiveProfile(JSON.stringify({ uses }));
		assert.equal(profileAllowlist(profiles), undefined, JSON.stringify(uses));
	}
	writeActiveProfile(ANTHROPIC_ONLY);
	writeFileSync(join(profiles, "ACTIVE"), " \n");
	assert.equal(profileAllowlist(profiles), undefined);
});

test("pinned session's subagent (header parentSession) inherits the pin", async () => {
	const parent = join(stateFile, "..", `2026-11-01_${PINNED}.jsonl`);
	writeFileSync(parent, JSON.stringify({ type: "session", id: PINNED }) + "\n");
	const s = pinnedSession("anthropic", { parentSession: parent });
	await s.boundary("session_start");
	await s.fire("429 rate_limit_error");
	assert.equal(s.switched.length, 0);
});

test("pin added after a fallback: the session is never restored to the other provider", async () => {
	const s = pinnedSession("openai");
	writeConfig(CONFIG);
	await s.boundary("session_start");
	await s.fire("429 rate_limit_error");
	assert.deepEqual(s.switched, [B]);
	writeConfig({ ...CONFIG, providerPins: { [PINNED]: "openai" } });
	writeFileSync(stateFile, "{}");
	await s.boundary("before_agent_start");
	assert.deepEqual(s.switched, [B]);
	assert.equal(s.ctx.model, B);
});

test("machine-local provider-pins.json beside the config pins a session too", async () => {
	const s = session();
	s.ctx.sessionManager.getSessionId = () => PINNED;
	writeFileSync(join(process.env.PI_PROVIDER_FALLBACK_CONFIG!, "..", "provider-pins.json"), JSON.stringify({ [PINNED]: "anthropic" }));
	await s.boundary("session_start");
	await s.fire("429 rate_limit_error");
	assert.equal(s.switched.length, 0);
	assert.match(s.notices.at(-1)![0], /pinned to anthropic/);
});

test("an in-memory subagent (no parentSession) inherits the pin of the main session in its process", async () => {
	writeConfig({ ...CONFIG, providerPins: { [PINNED]: "anthropic" } });
	const main = session({ hasUI: true });
	main.ctx.sessionManager.getSessionId = () => PINNED;
	await main.boundary("session_start");
	const child = session();
	child.ctx.sessionManager.getSessionId = () => "in-memory-child";
	await child.boundary("session_start");
	await child.fire("429 rate_limit_error");
	assert.equal(child.switched.length, 0);
	setProcessMainLineage([]);
	writeFileSync(stateFile, "{}");
	const free = session();
	await free.boundary("session_start");
	await free.fire("429 rate_limit_error");
	assert.deepEqual(free.switched, [B]);
});

test("sessionLineage ignores malformed header fields and stops on cycles", () => {
	assert.deepEqual(sessionLineage({ getHeader: () => ({ id: 123 as any }) }), []);
	const headers: Record<string, any> = { "/a": { id: "a1", parentSession: "/b" }, "/b": { id: "b1", parentSession: "/a" } };
	assert.deepEqual(sessionLineage({ getSessionId: () => "me", getHeader: () => ({ parentSession: "/a" }) }, f => headers[f]), ["me", "a1", "b1"]);
	assert.deepEqual(sessionLineage({ getSessionId: () => "me", getHeader: () => ({ parentSession: "/x" }) }, () => ({ id: "p", parentSession: 7 as any })), ["me", "p"]);
});

test("a headless root (-p/RPC, first session in the process) also passes its pin to in-memory subagents", async () => {
	writeConfig({ ...CONFIG, providerPins: { [PINNED]: "anthropic" } });
	const root = session();
	root.ctx.sessionManager.getSessionId = () => PINNED;
	await root.boundary("session_start");
	const child = session();
	child.ctx.sessionManager.getSessionId = () => "in-memory-child";
	await child.boundary("session_start");
	await child.fire("429 rate_limit_error");
	assert.equal(child.switched.length, 0);
});

test("reactive fallback reuses one brief through a failed request and subsequent tool work", async () => {
	const s = session();
	const ask = { role: "user", content: "Repair the failing formatter check." };
	const plan = { role: "assistant", stopReason: "toolUse", content: [
		{ type: "text", text: "I'll inspect the fixture first." },
		{ type: "thinking", thinking: "private reasoning must not be copied" },
	] };
	const result = { role: "toolResult", content: [{ type: "text", text: "tool result must not be copied" }] };
	s.messages.push(ask, plan, result);
	await s.fire("429");
	await s.boundary("agent_start"); // pi retries after the switch
	const { messages: [brief, ...history] } = await s.project();
	assert.equal(brief.customType, "provider-fallback-brief");
	assert.deepEqual(history, [ask, plan, result]);
	assert.match(brief.content, /Repair the failing formatter check/);
	assert.match(brief.content, /inspect the fixture first/);
	assert.doesNotMatch(brief.content, /must not be copied/);
	// A retryable error on the destination must not consume the request-only brief.
	assert.equal(await s.fire("Connection reset", { provider: B.provider, model: B.id }), undefined);
	await s.boundary("agent_start");
	assert.deepEqual((await s.project()).messages, [brief, ...s.messages]);
	s.messages.push({ role: "assistant", stopReason: "toolUse", content: [{ type: "text", text: "I found the fixture; now running the formatter." }] }, result);
	assert.deepEqual((await s.project()).messages, [brief, ...s.messages]);
	assert.equal(await s.boundary("agent_before_settle"), undefined);
	await s.boundary("agent_settled");
	assert.equal(await s.project(), undefined);
	assert.deepEqual(s.sent, []);
});

test("non-retryable fallback reuses its brief through the existing settle continuation", async () => {
	const s = session();
	await s.fire("usage limit reached");
	const entries: unknown[] = [];
	assert.deepEqual(await s.boundary("agent_before_settle", { entries }), { entries, continue: true });
	await s.boundary("agent_start");
	const [brief] = (await s.project()).messages;
	assert.equal(brief.customType, "provider-fallback-brief");
	s.messages.push({ role: "assistant", provider: B.provider, model: B.id, stopReason: "stop", content: [{ type: "text", text: "All targeted checks passed." }] });
	assert.deepEqual((await s.project()).messages, [brief, ...s.messages]);
	assert.equal(await s.boundary("agent_before_settle", { entries }), undefined);
	await s.boundary("agent_settled");
	assert.equal(await s.project(), undefined);
	assert.deepEqual(s.sent, []);
});

test("preemptive fallback briefs pending work but not an idle startup", async () => {
	for (const pending of [false, true]) {
		writeFileSync(stateFile, JSON.stringify({ "anthropic/a": { until: hour(), since: 0 } }));
		const s = session();
		await s.boundary(pending ? "before_agent_start" : "session_start");
		assert.deepEqual(s.switched, [B]);
		const first = await s.project();
		assert.equal(first?.messages[0]?.customType, pending ? "provider-fallback-brief" : undefined);
		assert.deepEqual(await s.project(), first);
		await s.boundary("agent_settled");
		assert.equal(await s.project(), undefined);
		assert.deepEqual(s.sent, []);
	}
});

test("the brief bounds history and omits sensitive conversational excerpts", async () => {
	const s = session();
	s.messages.push(
		{ role: "user", content: "Use this API key: hidden-short-value" },
		{ role: "assistant", content: [{ type: "text", text: "A long previous plan. ".repeat(100) }] },
	);
	await s.fire("429");
	const brief = (await s.project()).messages[0].content;
	assert.doesNotMatch(brief, /hidden-short-value/);
	assert.match(brief, /A long previous plan/);
	assert.ok(brief.length < 1200);
});

test("a long source path is kept but an opaque token inside a path is not", async () => {
	const s = session();
	const sourcePath = "./src/runtime/extensions/provider-fallback-continuation.test.ts";
	const opaque = "QcLj7WqgBN08PGOSfKBMcb56WmQb8HEDW";
	s.messages.push(
		{ role: "user", content: `Check ${sourcePath}.` },
		{ role: "assistant", stopReason: "toolUse", content: [{ type: "text", text: `Looked at /tmp/assets/${opaque}.txt` }] },
	);
	await s.fire("429");
	const [{ content }] = (await s.project()).messages;
	assert.ok(content.includes(sourcePath));
	assert.ok(!content.includes(opaque));
});

async function settleAfterFallback(s: ReturnType<typeof session>, text: string) {
	await s.fire("429");
	await s.boundary("agent_start");
	const [brief] = (await s.project()).messages;
	s.messages.push({ role: "assistant", provider: B.provider, model: B.id, stopReason: "stop", content: [{ type: "text", text }] });
	await s.boundary("agent_settled");
	return brief;
}

test("fallback nudges once after the default 90-second grace on an announced next step", async t => {
	const tick = recoveryClock(t);
	const s = session();
	await settleAfterFallback(s, "I found the typo. Next I will update the fixture.");
	await tick(89_000);
	assert.deepEqual(s.sent, []);
	await tick(1_000);
	assert.equal(s.sent.length, 1);
	assert.equal(s.sent[0].message.customType, "provider-fallback-nudge");
	assert.deepEqual(s.sent[0].options, { triggerTurn: true });
	await s.boundary("agent_settled");
	await tick(90_000);
	assert.equal(s.sent.length, 1);
});

test("fallback continues and nudges when the context cannot report pending messages", async t => {
	const tick = recoveryClock(t);
	const s = session();
	delete s.ctx.hasPendingMessages;
	await s.boundary("session_start");
	await settleAfterFallback(s, "Next I will update the fixture.");
	await tick(90_000);
	assert.equal(s.sent[0]?.message.customType, "provider-fallback-nudge");
});

test("the custom nudge turn carries the same brief and cannot schedule another nudge", async t => {
	const tick = recoveryClock(t);
	const s = session();
	const brief = await settleAfterFallback(s, "I'll now inspect the fixture.");
	await tick(90_000);
	assert.equal(s.sent.length, 1);
	const message = { ...s.sent[0].message, role: "custom", timestamp: Date.now() };
	await s.boundary("before_agent_start", { messageType: "custom", message });
	await s.boundary("agent_start");
	s.messages.push(message);
	assert.deepEqual((await s.project()).messages, [brief, ...s.messages]);
	s.messages.push({ role: "assistant", provider: B.provider, model: B.id, stopReason: "stop", content: [{ type: "text", text: "Next I will run the formatter." }] });
	await s.boundary("agent_settled");
	assert.equal(await s.project(), undefined);
	await tick(90_000);
	assert.equal(s.sent.length, 1);
});

test("a stale context when the nudge timer fires ends the episode without sending", async t => {
	const tick = recoveryClock(t);
	const s = session();
	await settleAfterFallback(s, "I'll now inspect the fixture.");
	s.ctx.isIdle = () => { throw new Error("stale context"); };
	await tick(90_000);
	assert.deepEqual(s.sent, []);
	assert.equal(await s.project(), undefined);
});

test("fallback nudges after configurable grace on a routine question or an unfinished checklist", async t => {
	const tick = recoveryClock(t);
	writeConfig({ ...CONFIG, idleNudgeGraceSeconds: 3 });
	for (const text of ["Should I use a mock or a fixture for the test?", "Working checklist:\n- [x] Fix typo\n- [ ] Run test"]) {
		writeFileSync(stateFile, "{}");
		const s = session();
		await settleAfterFallback(s, text);
		await tick(3_000);
		assert.equal(s.sent.length, 1, text);
	}
});

test("completion, human-only questions and legitimate waiting do not trigger a nudge", async t => {
	const tick = recoveryClock(t);
	for (const text of [
		"Done. All targeted checks passed.",
		"Next: no further work.",
		"Should I use the production credentials for the smoke test?",
		"The watch is armed. Next I will run the smoke test when the child finishes.",
		"Should we proceed?",
	]) {
		writeFileSync(stateFile, "{}");
		const s = session();
		await settleAfterFallback(s, text);
		await tick(90_000);
		assert.deepEqual(s.sent, [], text);
	}
});

test("input, manual model choice, abort, shutdown and queued work suppress an armed nudge", async t => {
	const tick = recoveryClock(t);
	const interrupts: Record<string, (s: ReturnType<typeof session>) => unknown> = {
		input: s => s.boundary("input"),
		"manual model choice": s => s.select(C),
		abort: s => s.boundary("agent_settled", { aborted: true }),
		shutdown: s => s.boundary("session_shutdown"),
		"queued work": s => { s.ctx.hasPendingMessages = () => true; },
		"branch change": s => s.boundary("session_tree"),
	};
	for (const [name, interrupt] of Object.entries(interrupts)) {
		writeFileSync(stateFile, "{}");
		const s = session();
		await settleAfterFallback(s, "I'll now inspect the fixture.");
		await interrupt(s);
		await tick(90_000);
		assert.deepEqual(s.sent, [], name);
	}
});

test("the brief lists only bounded, live work owned by this session", async t => {
	const globals = globalThis as Record<symbol, unknown>;
	const jobs = Symbol.for("pi-jobs.sessionOwners.v2");
	const agents = Symbol.for("pi-subagents:manager");
	const previous = [globals[jobs], globals[agents]];
	t.after(() => {
		for (const [i, key] of [jobs, agents].entries()) {
			if (previous[i] === undefined) delete globals[key];
			else globals[key] = previous[i];
		}
	});
	globals[jobs] = new Map([
		["sid", { version: 2, manager: { list: () => [
			{ id: "j1", status: "running", kind: "watch", label: "Fixture watch" },
			{ id: "j2", status: "succeeded", kind: "command", label: "Finished job" },
			{ id: "j3", status: "running", kind: "command", label: "token=private-value" },
		] } }],
	]);
	globals[agents] = { getRecord: (id: string) => ({
		status: "running", rootSessionId: id === "mine" ? "sid" : "other", handle: id === "mine" ? "Reviewer" : "Unrelated child",
	}) };
	const s = session();
	s.messages.push(...["mine", "other"].map(agentId => ({ role: "toolResult", toolName: "Agent", details: { agentId } })));
	await s.fire("429");
	const { content } = (await s.project()).messages[0];
	assert.match(content, /Fixture watch/);
	assert.match(content, /Reviewer/);
	assert.doesNotMatch(content, /Finished job|private-value|Unrelated child/);
});
