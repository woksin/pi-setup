import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createInboxWake } from "../extensions/inbox-wake.ts";
import { firstRunSince, type ExecWatch } from "./inbox-wake.ts";
import { tempDir } from "./test-tmp.ts";

const agentDir = fileURLToPath(new URL("../", import.meta.url));
const id = "test-session";
const filename = "L0-to-L9-topic.md";

function lane(options: { env?: NodeJS.ProcessEnv; hasUI?: boolean; exec?: ExecWatch; now?: number; branch?: unknown[] } = {}) {
	const inbox = tempDir("inbox-wake-");
	const statuses = join(inbox, "status");
	mkdirSync(statuses);
	const env = { PI_LANE_ID: "L9", PI_CODING_AGENT_DIR: agentDir, INBOX_DIR: inbox, ...options.env };
	const calls: Parameters<ExecWatch>[] = [];
	const messages: Parameters<ExtensionAPI["sendMessage"]>[] = [];
	const warnings: string[] = [];
	const handlers = new Map<string, (event: unknown, ctx: unknown) => void>();
	const timers = new Map<() => void, number>();
	createInboxWake({
		env,
		exec: (...call) => { calls.push(call); options.exec?.(...call); },
		later: (fn, ms) => { timers.set(fn, ms); return () => { timers.delete(fn); }; },
		...(options.now === undefined ? {} : { now: () => options.now! }),
	})({
		on: (event: string, handler: (event: unknown, ctx: unknown) => void) => handlers.set(event, handler),
		sendMessage: (...args: Parameters<ExtensionAPI["sendMessage"]>) => messages.push(args),
	} as unknown as ExtensionAPI);
	function emit(event: string) {
		handlers.get(event)?.({}, {
			hasUI: options.hasUI ?? true,
			sessionManager: { getSessionId: () => id, getBranch: () => options.branch ?? [] },
			ui: { notify: (msg: string, level: string) => { assert.equal(level, "warning"); warnings.push(msg); } },
		});
	}
	emit("session_start");
	return {
		env, inbox, calls, messages, warnings, emit,
		get delays() { return [...timers.values()]; },
		tick() {
			for (const fn of [...timers.keys()]) { timers.delete(fn); fn(); }
		},
		status(text: string) { writeFileSync(join(statuses, "L9.status"), text); },
	};
}

function assertWake(messages: ReturnType<typeof lane>["messages"], files: string[]) {
	assert.equal(messages.length, 1);
	const [[message, options]] = messages;
	assert.equal(message.customType, "inbox-wake");
	assert.equal(message.display, true);
	assert.deepEqual(message.details, { lane: "L9", files });
	assert.deepEqual(options, { triggerTurn: true, deliverAs: "followUp" });
	assert.equal(typeof message.content, "string");
	assert.deepEqual((message.content as string).split("\n").slice(1, 1 + Math.min(files.length, 20)), files.slice(0, 20));
}

test("an idle lane starts promptly and wakes once with the files reported by inbox-watch", async () => {
	const w = lane({ env: { INBOX_ALIASES: "ALIAS" } });
	assert.deepEqual(w.delays, [5000]);
	w.tick();
	assert.deepEqual(w.delays, [120_000]);
	const [[file, args, opts, done]] = w.calls;
	assert.equal(file, join(agentDir, "bin", "inbox-watch"));
	assert.deepEqual(args, ["L9"]);
	const { INBOX_FIRST_RUN_SINCE: since, ...passed } = opts.env;
	assert.deepEqual(passed, w.env);
	assert.match(String(since), /^\d+$/);
	assert.equal(opts.timeout, 30_000);
	const files = Array.from({ length: 22 }, (_, i) => `L0-to-L9-topic-${i}.md`);
	done(null, `${files.join("\n")}\n`, "");
	await setImmediate();
	assertWake(w.messages, files);
	const content = w.messages[0][0].content as string;
	assert.ok(!content.includes(files[20]));
	assert.match(content.split("\n")[21], /\b2\b/);
});

test("an empty scan keeps the lane asleep and polling", async () => {
	const w = lane({ env: { PI_LANE_ID: undefined, PI_ORCH_ID: "L9", INBOX_WAKE_SECONDS: "15" } });
	w.tick();
	assert.deepEqual(w.delays, [15_000]);
	assert.deepEqual(w.calls[0][1], ["L9"]);
	w.calls[0][3](Object.assign(new Error(), { code: 1 }), "", "");
	await setImmediate();
	assert.deepEqual(w.messages, []);
	assert.deepEqual(w.warnings, []);
	w.tick();
	assert.equal(w.calls.length, 2);
});

for (const [name, options] of [
	["no lane", { env: { PI_LANE_ID: undefined } }],
	["invalid lane", { env: { PI_LANE_ID: "not-a-lane-id" } }],
	["no UI", { hasUI: false }],
	["disabled", { env: { INBOX_WAKE_SECONDS: "0" } }],
	["no watcher executable", { env: { PI_CODING_AGENT_DIR: tempDir("inbox-wake-no-bin-") } }],
] as const) {
	test(`does not schedule polling with ${name}`, () => {
		const w = lane(options);
		assert.deepEqual(w.delays, []);
		w.tick();
		assert.deepEqual(w.calls, []);
	});
}

for (const [name, status] of [
	["parked", 'parked "review" until 2027-01-01T00:00:00Z\n'],
	["invalid", "not a lane status\n"],
]) {
	test(`does not scan the inbox while lane status is ${name}`, () => {
		const w = lane();
		w.status(status);
		w.tick();
		assert.deepEqual(w.calls, []);
		w.status("working since 2026-12-07T00:00:00Z\n");
		w.tick();
		assert.equal(w.calls.length, 1);
	});
}

test("ticks do not start another scan while one is running", async () => {
	const w = lane();
	w.tick();
	w.tick();
	w.tick();
	assert.equal(w.calls.length, 1);
	w.calls[0][3](null, `${filename}\n`, "");
	await setImmediate();
	assertWake(w.messages, [filename]);
	w.tick();
	assert.equal(w.calls.length, 2);
});

test("a failed scan and a timeout each warn once without stopping future wakes", async () => {
	const w = lane();
	const failed = Object.assign(new Error(), { code: 2 });
	const timeout = Object.assign(new Error(), { killed: true });
	for (const [i, error] of [failed, failed, timeout, timeout].entries()) {
		w.tick();
		w.calls[i][3](error, "", "scan failure\n");
		await setImmediate();
		assert.equal(w.warnings.length, i < 2 ? 1 : 2);
		assert.deepEqual(w.messages, []);
	}
	w.tick();
	w.calls[4][3](null, `${filename}\n`, "");
	await setImmediate();
	assertWake(w.messages, [filename]);
});

for (const [start, finish] of [
	["session_before_compact", "session_compact"],
	["session_before_compact", "session_compact_failed"],
	["session_before_tree", "session_tree"],
	["session_before_tree", "agent_start"],
]) {
	test(`skips a scan between ${start} and ${finish}`, () => {
		const w = lane();
		w.emit(start);
		w.tick();
		assert.deepEqual(w.calls, []);
		w.emit(finish);
		w.tick();
		assert.equal(w.calls.length, 1);
	});
}

test("skips a scan during a context handoff", () => {
	const isolated = tempDir("inbox-wake-handoff-");
	const statusDir = join(isolated, "context-budget", "status");
	mkdirSync(statusDir, { recursive: true });
	// The exec is fake; provide an executable entry point in the isolated agent dir.
	mkdirSync(join(isolated, "bin"));
	writeFileSync(join(isolated, "bin", "inbox-watch"), "", { mode: 0o700 });
	const w = lane({ env: { PI_CODING_AGENT_DIR: isolated } });
	const path = join(statusDir, `${id}.json`);
	writeFileSync(path, JSON.stringify({ phase: "handoff-pending-commit" }));
	w.tick();
	assert.deepEqual(w.calls, []);
	writeFileSync(path, JSON.stringify({ phase: "handoff-pending-commit", projected: true }));
	w.tick();
	assert.equal(w.calls.length, 1);
});

test("a hold starting during a scan delays delivery without losing the already-scanned files", async () => {
	const w = lane();
	w.tick();
	w.emit("session_before_compact");
	w.calls[0][3](null, `${filename}\n`, "");
	await setImmediate();
	assert.deepEqual(w.messages, []);
	w.tick();
	assert.equal(w.calls.length, 1);
	w.emit("session_compact");
	w.tick();
	assertWake(w.messages, [filename]);
});

test("shutting down stops polling and suppresses delivery from a pending scan", async () => {
	const w = lane();
	w.tick();
	w.emit("session_shutdown");
	assert.deepEqual(w.delays, []);
	w.calls[0][3](null, `${filename}\n`, "");
	await setImmediate();
	assert.deepEqual(w.messages, []);
});

test("the real inbox-watch first arms a marker and then wakes for a new file", async () => {
	const scans: Promise<void>[] = [];
	const w = lane({
		env: { PATH: process.env.PATH, HOME: process.env.HOME, INBOX_SETTLE_SECONDS: "0" },
		exec: (file, args, options, done) => scans.push(new Promise(resolve => {
			execFile(file, args, options, (...result) => { done(...result); resolve(); });
		})),
	});
	const marker = join(w.inbox, "L9-inbox.marker");
	w.tick();
	assert.equal(scans.length, 1);
	await scans[0];
	assert.ok(existsSync(marker));
	assert.deepEqual(w.messages, []);
	assert.deepEqual(w.warnings, []);
	writeFileSync(join(w.inbox, filename), "Hello lane\n");
	w.tick();
	assert.equal(scans.length, 2);
	await scans[1];
	assertWake(w.messages, [filename]);
});

test("the first-run cutoff is the earlier of the last assistant turn and 6 h ago, at most 24 h back", () => {
	const now = Date.parse("2026-12-07T20:00:00Z");
	const turn = (at: string) => ({ type: "message", timestamp: at, message: { role: "assistant" } });
	const at = (iso: string) => Date.parse(iso) / 1000;
	assert.equal(firstRunSince([], now), at("2026-12-07T14:00:00Z"));
	assert.equal(firstRunSince([turn("2026-12-07T19:59:00Z")], now), at("2026-12-07T14:00:00Z"));
	assert.equal(firstRunSince([turn("2026-12-07T09:00:00Z"), { type: "custom" }], now), at("2026-12-07T09:00:00Z"));
	assert.equal(firstRunSince([turn("2026-12-01T09:00:00Z")], now), at("2026-12-06T20:00:00Z"));
	assert.equal(firstRunSince([], now, { INBOX_WAKE_FIRST_RUN_HOURS: "1" }), at("2026-12-07T19:00:00Z"));
});

function realLane(now?: number) {
	const scans: Promise<void>[] = [];
	const w = lane({
		now,
		env: { PATH: process.env.PATH, HOME: process.env.HOME, INBOX_SETTLE_SECONDS: "0" },
		exec: (file, args, options, done) => scans.push(new Promise(resolve => {
			execFile(file, args, options, (...result) => { done(...result); resolve(); });
		})),
	});
	return { w, scans };
}

test("the real inbox-watch reports messages already unread before its first run instead of baselining them", async () => {
	const { w, scans } = realLane();
	writeFileSync(join(w.inbox, filename), "Unread before install\n");
	writeFileSync(join(w.inbox, "L9-to-L0-reply.md"), "Sent by this lane\n");
	await new Promise(resolve => setTimeout(resolve, 3100)); // past inbox-watch's documented 2 s re-report overlap
	w.tick();
	await scans[0];
	assert.ok(existsSync(join(w.inbox, "L9-inbox.marker")));
	assertWake(w.messages, [filename]);
	w.tick();
	await scans[1];
	assert.equal(w.messages.length, 1); // reported once, then marked
});

test("the real inbox-watch still baselines messages from before the first-run cutoff", async () => {
	const { w, scans } = realLane(Date.now() + 8 * 3_600_000); // cutoff 2 h in the future: every file is older
	writeFileSync(join(w.inbox, filename), "Old message\n");
	w.tick();
	await scans[0];
	assert.deepEqual(w.messages, []);
	assert.deepEqual(w.warnings, []);
});
