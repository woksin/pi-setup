import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { laneCtx } from "./lanes-terminal.test.ts";
import { defaults, validate, type Config, type Lane } from "../src/lanes/config.ts";
import { run } from "../src/lanes/commands/run.ts";
import { realpathSync } from "node:fs";

async function launch(setup: (c: Config, ctx: ReturnType<typeof laneCtx>, wt: string) => void, trust: boolean, id = "L1") {
  const out: string[] = []; const argv: string[][] = [];
  const ctx = laneCtx({ which: () => "/fake/pi-session", out: s => out.push(s), realpath: realpathSync, admissionInventory: async () => [{ pid: process.pid, ppid: 1, start: "owner", pi: false }],
    spawnInherited: (_e, args) => { argv.push(args); return { pid: 0, done: Promise.resolve({ code: 0, signal: null }), signal: () => {} }; } });
  const c = defaults(ctx.home, ctx.home); c.reposRoot = ctx.home; c.launch.approveProjectTrust = trust;
  mkdirSync(join(ctx.home, "prompts")); writeFileSync(join(ctx.home, c.coordinator.prompt), "x"); writeFileSync(join(ctx.home, "prompts/L1.md"), "x");
  const wt = join(ctx.home, ".worktrees", "repo-one"); mkdirSync(join(wt, ".pi"), { recursive: true }); writeFileSync(join(wt, ".pi/settings.json"), "{}");
  c.lanes.push({ id: "L1", repo: "o/repo", group: null, worktree: "repo-one", branch: "b", prompt: "prompts/L1.md" } as Lane);
  setup(c, ctx, wt); validate(c, ctx.home, ctx.home);
  assert.equal(await run(id, {}, c, ctx.home, ctx), 0);
  return { args: argv[0], out };
}
const prompt = (args: string[]) => args[args.length - 1];

test("approves lanes-created worktree when opted in", async () => {
  const r = await launch(() => {}, true);
  assert.equal(r.args[0], "--approve"); assert.match(prompt(r.args), /^@.*L1\.md$/);
  assert.ok(r.out.some(l => l.startsWith("project trust approved")));
});
test("default off keeps prompt and prints hint", async () => {
  const r = await launch(() => {}, false);
  assert.ok(!r.args.includes("--approve")); assert.ok(r.out.some(l => /launch\.approveProjectTrust/.test(l)));
});
test("coordinator is never approved", async () => {
  const r = await launch(() => {}, true, "coordinator");
  assert.ok(!r.args.includes("--approve"));
});
test("custom cwd lane is not approved", async () => {
  const r = await launch((c, _x, wt) => { c.lanes[0].cwd = wt; }, true);
  assert.ok(!r.args.includes("--approve"));
});
test("symlinked worktree escaping worktreesDir is not approved", async () => {
  const r = await launch((c, ctx, wt) => {
    const outside = join(ctx.home, "outside"); mkdirSync(outside); const link = join(ctx.home, ".worktrees", "link");
    symlinkSync(outside, link); c.lanes[0].worktree = "link"; void wt;
  }, true);
  assert.ok(!r.args.includes("--approve"));
});
test("validate rejects non-boolean approveProjectTrust and accepts absent", () => {
  const c = defaults("/tmp/x", "/tmp"); (c.launch as Record<string, unknown>).approveProjectTrust = "yes";
  assert.throws(() => validate(c), /approveProjectTrust/);
  delete c.launch.approveProjectTrust; validate(c);
});

const modelOf = (args: string[]) => args[args.indexOf("--model") + 1];
test("launch passes opus to the coordinator and sonnet to lanes by default", async () => {
  assert.equal(modelOf((await launch(() => {}, false, "coordinator")).args), "anthropic/claude-opus-5-5");
  assert.equal(modelOf((await launch(() => {}, false)).args), "anthropic/claude-sonnet-5-5");
});
test("launch model comes from lane.model, then launch.laneModel / launch.coordinatorModel", async () => {
  const set = (c: Config) => { c.launch.laneModel = "x/lane"; c.launch.coordinatorModel = "x/coord"; };
  assert.equal(modelOf((await launch(set, false)).args), "x/lane");
  assert.equal(modelOf((await launch(set, false, "coordinator")).args), "x/coord");
  assert.equal(modelOf((await launch(c => { set(c); c.lanes[0].model = "anthropic/claude-opus-5-5"; }, false)).args), "anthropic/claude-opus-5-5");
});
test("validate rejects empty or non-string model options", () => {
  for (const mutate of [(c: Config) => { c.launch.laneModel = ""; }, (c: Config) => { (c.launch as Record<string, unknown>).coordinatorModel = 5; }, (c: Config) => { c.lanes.push({ id: "L1", repo: "o/r", group: null, worktree: "w", branch: "b", prompt: "p", model: "" } as Lane); }]) {
    const c = defaults("/tmp/x", "/tmp"); mutate(c);
    assert.throws(() => validate(c), /[mM]odel/);
  }
});
