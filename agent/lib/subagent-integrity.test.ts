import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gateExitInText, hasHedge, integrityWarnings, isFailedStatus, lastGateExit, overrideNotice, parseNotifications, readLastGateExit, readTail } from "./subagent-integrity.ts";
import { ResultTracker } from "../extensions/subagent-result-guard.ts";

const tool = (text: string, toolName = "bash") => JSON.stringify({ type: "message", message: { role: "toolResult", toolName, content: [{ type: "text", text }] } });
const note = (status: string, result: string) =>
  `<task-notification>\n<task-id>a1</task-id>\n<status>${status}</status>\n<result>${result}</result>\n</task-notification>`;

test("parseNotifications decodes status and result", () => {
  const [n] = parseNotifications(note("Error: 429 &lt;rate&gt;", "No output."));
  assert.deepEqual(n, { id: "a1", status: "Error: 429 <rate>", result: "No output." });
});

test("failed statuses", () => {
  for (const s of ["Error: x", "Aborted (max turns exceeded)", "Stopped"]) assert.ok(isFailedStatus(s), s);
  for (const s of ["Done", "Wrapped up (turn limit)"]) assert.ok(!isFailedStatus(s), s);
});

test("gate exit from log and finished lines", () => {
  assert.deepEqual(gateExitInText("x\npi-phase: log=/r/.ai-work/t/build.log exit=1 lines=9"), { label: "build.log", exit: 1 });
  assert.deepEqual(gateExitInText("pi-phase: finished kind=build label=Tier1 Release exit=2"), { label: "Tier1 Release", exit: 2 });
  assert.equal(gateExitInText("nothing"), undefined);
});

test("last gate exit wins; ignores non-bash and malformed lines", () => {
  const jsonl = [
    tool("pi-phase: finished kind=build label=A exit=1"),
    "not json exit=5",
    tool("pi-phase: finished kind=test label=B exit=0"),
    tool("pi-phase: finished kind=test label=C exit=7", "read"),
  ].join("\n");
  assert.deepEqual(lastGateExit(jsonl), { label: "B", exit: 0 });
  assert.equal(lastGateExit(tool("hello")), undefined);
});

test("hedges", () => {
  assert.ok(hasHedge("Build failed, not done"));
  assert.ok(hasHedge("Gate waived by parent"));
  assert.ok(!hasHedge("All done; tests pass."));
});

test("warnings: error status is not a completion", () => {
  const [w] = integrityWarnings({ id: "a1", status: "Error: boom", result: "x" }, undefined);
  assert.match(w, /NOT a completion/);
});

test("warnings: non-zero gate without hedge warns; with hedge or exit 0 does not", () => {
  const rec = { sessionFile: "/f" };
  const fail = () => ({ exit: 1, label: "Tier1" });
  const [w] = integrityWarnings({ id: "a1", status: "Done", result: "Finished, all good" }, rec, fail);
  assert.equal(w, "subagent a1: last gate exit=1 (Tier1); treat as NOT done unless waived");
  assert.deepEqual(integrityWarnings({ id: "a1", status: "Done", result: "Tier 1 failed, unverified" }, rec, fail), []);
  assert.deepEqual(integrityWarnings({ id: "a1", status: "Done", result: "ok" }, rec, () => ({ exit: 0, label: "x" })), []);
  assert.deepEqual(integrityWarnings({ id: "a1", status: "Done", result: "ok" }, undefined, fail), []);
});

test("unrelated log=… exit=… output does not count as a gate", () => {
  const jsonl = [
    tool("pi-phase: finished kind=build label=Tier1 exit=1"),
    tool("report: log=/tmp/report.log exit=0 lines=2"),
    tool("echo log=/tmp/x.log exit=0 lines=2"),
  ].join("\n");
  assert.deepEqual(lastGateExit(jsonl), { label: "Tier1", exit: 1 });
  assert.equal(gateExitInText("x log=/a exit=0 lines=1"), undefined);
});

test("more hedges", () => {
  for (const r of ["Verification exit=124; awaiting follow-up", "tests pending", "integration not run"]) assert.ok(hasHedge(r), r);
});

test("readTail bounds the read and drops the partial first line", () => {
  const dir = mkdtempSync(join(tmpdir(), "si-"));
  const file = join(dir, "s.jsonl");
  const old = tool("pi-phase: finished kind=build label=Old exit=9");
  const last = tool("pi-phase: finished kind=build label=New exit=1");
  writeFileSync(file, `${old}\n${"x".repeat(5000)}\n${last}\n`);
  const text = readTail(file, 200);
  assert.ok(!text.includes("Old"));
  assert.deepEqual(lastGateExit(text), { label: "New", exit: 1 });
  assert.deepEqual(readLastGateExit(file), { label: "New", exit: 1 });
  assert.equal(readLastGateExit(join(dir, "missing")), undefined);
});

test("reload replay does not re-warn; a fresh notification afterwards does", () => {
  (globalThis as Record<symbol, unknown>)[Symbol.for("pi-subagents:manager")] = undefined;
  const msg = (id: string, status: string) => ({ role: "custom", customType: "subagent-notification", timestamp: Math.random(),
    content: `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<result>No output.</result>\n</task-notification>` });
  const t = new ResultTracker();
  const seen: string[] = [];
  t.onFresh = (n, r) => seen.push(...integrityWarnings(n, r));
  t.replay(() => t.notification(msg("old", "Error: boom")));
  assert.deepEqual(seen, []);
  t.notification(msg("old", "Error: boom")); // same id already delivered by replay
  assert.deepEqual(seen, []);
  t.notification(msg("new", "Error: boom"));
  assert.equal(seen.length, 1);
  assert.match(seen[0], /subagent new/);
});

test("expanded complete notification blocks the fetch; truncated-at-limit allows one", () => {
  const marker = "\n...(truncated, use get_subagent_result for full output)";
  const reg = (result: string) => { (globalThis as Record<symbol, unknown>)[Symbol.for("pi-subagents:manager")] = { getRecord: () => ({ status: "completed", result }) }; };
  const msg = (id: string, preview: string) => ({ role: "custom", customType: "subagent-notification", timestamp: Math.random(),
    content: `<task-notification>\n<task-id>${id}</task-id>\n<status>completed</status>\n<result>${preview}${marker}</result>\n</task-notification>` });
  try {
    reg("r".repeat(1200));
    const whole = new ResultTracker();
    whole.notification(msg("w1", "r".repeat(500)));
    assert.match(whole.fetch("w1", false) ?? "", /already delivered/);
    reg("r".repeat(3000));
    const cut = new ResultTracker();
    cut.notification(msg("c1", "r".repeat(500)));
    assert.equal(cut.fetch("c1", false), undefined);
  } finally {
    (globalThis as Record<symbol, unknown>)[Symbol.for("pi-subagents:manager")] = undefined;
  }
});

test("fetch of a running agent is blocked without wait; fails open otherwise", () => {
  const set = (rec: unknown) => { (globalThis as Record<symbol, unknown>)[Symbol.for("pi-subagents:manager")] = rec === undefined ? undefined : { getRecord: (id: string) => id === "r1" ? rec : undefined }; };
  try {
    const t = new ResultTracker();
    set({ status: "running" });
    assert.match(t.fetch("r1", false) ?? "", /r1 is still running.*do not poll/);
    assert.match(t.fetch("r1", true) ?? "", /still running/);
    assert.equal(t.fetch("r1", false, true), undefined);
    set({ status: "queued" });
    assert.match(t.fetch("r1", false) ?? "", /still running/);
    set({ status: "completed" });
    assert.equal(t.fetch("r1", false), undefined); // no delivered state: existing behaviour
    assert.equal(t.fetch("unknown", false), undefined);
    set(undefined);
    assert.equal(t.fetch("r1", false), undefined);
  } finally {
    set(undefined);
  }
});

test("oversized reports are logged once per fresh notification, not on replay", async () => {
  const { reportOversize } = await import("../extensions/subagent-result-guard.ts");
  const { readFileSync, existsSync } = await import("node:fs");
  const file = join(mkdtempSync(join(tmpdir(), "os-")), "errors.jsonl");
  const prev = process.env.PI_EFFICIENCY_ERRORS_FILE;
  process.env.PI_EFFICIENCY_ERRORS_FILE = file;
  const results: Record<string, string> = { big: "x".repeat(2000), small: "x".repeat(100), old: "x".repeat(2000) };
  (globalThis as Record<symbol, unknown>)[Symbol.for("pi-subagents:manager")] = { getRecord: (id: string) => ({ status: "completed", type: "ops", result: results[id] }) };
  const msg = (id: string) => ({ role: "custom", customType: "subagent-notification", timestamp: Math.random(),
    content: `<task-notification>\n<task-id>${id}</task-id>\n<status>completed</status>\n<result>ok</result>\n</task-notification>` });
  try {
    const t = new ResultTracker();
    t.onFresh = reportOversize;
    t.replay(() => t.notification(msg("old")));
    t.notification(msg("small"));
    assert.equal(existsSync(file), false);
    t.notification(msg("big"));
    t.notification(msg("big"));
    const lines = readFileSync(file, "utf8").trim().split("\n").map(l => JSON.parse(l));
    assert.equal(lines.length, 1);
    assert.equal(lines[0].event, "oversized-report");
    assert.match(lines[0].message, /ops big report 2000 chars > 1500/);
  } finally {
    (globalThis as Record<symbol, unknown>)[Symbol.for("pi-subagents:manager")] = undefined;
    if (prev === undefined) delete process.env.PI_EFFICIENCY_ERRORS_FILE; else process.env.PI_EFFICIENCY_ERRORS_FILE = prev;
  }
});

test("expansion is decided once: a record that later vanishes cannot turn a refused fetch into a truncated preview", () => {
  const marker = "\n...(truncated, use get_subagent_result for full output)";
  const set = (rec: unknown) => { (globalThis as Record<symbol, unknown>)[Symbol.for("pi-subagents:manager")] = rec === undefined ? undefined : { getRecord: () => rec }; };
  const text = `<task-notification>\n<task-id>wf1</task-id>\n<status>completed</status>\n<result>${"r".repeat(500)}${marker}</result>\n</task-notification>`;
  try {
    set({ status: "completed", result: "r".repeat(1200) });
    const t = new ResultTracker();
    t.notification({ role: "custom", customType: "subagent-notification", timestamp: 1, content: text });
    const first = t.expand(text);
    assert.ok(!first.includes("truncated"));
    set(undefined); // record evicted before the next context pass
    assert.equal(t.expand(text), first); // model keeps seeing the same whole report (stable prefix)
    assert.match(t.fetch("wf1", false) ?? "", /already delivered/);
  } finally {
    set(undefined);
  }
});

test("overrideNotice discloses only parameters the agent file outranked", () => {
  const cases: Array<[Parameters<typeof overrideNotice>[0], string | undefined]> = [
    [undefined, undefined],
    [{ modelId: "claude-sonnet-5-5", thinking: "medium" }, undefined],
    [{ modelId: "claude-sonnet-5-5", thinking: "medium", requestedModel: "anthropic/claude-opus-5-5", requestedThinking: "xhigh" },
      'Note: model "anthropic/claude-opus-5-5" ignored, runs on claude-sonnet-5-5; thinking "xhigh" ignored, runs at medium (the agent type pins it).'],
    [{ modelId: "gpt-6.2-sol", thinking: "high", requestedThinking: "low" }, 'Note: thinking "low" ignored, runs at high (the agent type pins it).'],
    [{ thinking: "high", requestedThinking: "high" }, undefined],
  ];
  for (const [invocation, expected] of cases) assert.equal(overrideNotice(invocation), expected, JSON.stringify(invocation));
});
