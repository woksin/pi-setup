import { spawnSync } from "node:child_process";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempDir, REPO } from "./helpers/home.ts";
import type { LanesCtx } from "../src/lanes/ctx.ts";
import { main } from "../src/lanes/cli.ts";
import { defaults, loadConfig, saveConfig } from "../src/lanes/config.ts";
import { readTemplate, renderTemplate, templateVars } from "../src/lanes/templates.ts";
function fixture() {
  const home = tempDir("lanes-commands"); const lines: string[] = []; const errors: string[] = []; const calls: string[] = [];
  const ctx: LanesCtx = { home, cwd: home, env: {}, platform: "linux", now: () => new Date(2026, 0, 2, 3, 4),
    run: async (name, args) => { calls.push(`${name} ${args.join(" ")}`); return { code: 1, stdout: "", stderr: "no", timedOut: false }; },
    which: () => undefined, out: (s) => lines.push(s), err: (s) => errors.push(s), stdinTTY: true, readStdin: async () => "stdin body",
    templatesDir: join(REPO, "installer/lanes/templates"), piAgentDir: join(home, "agent"), loadModule: async () => ({}), realpath: (p) => p };
  return { home, lines, errors, calls, ctx };
}
function snapshot(root: string): unknown {
  return readdirSync(root).sort().map((name) => { const p = join(root, name); const s = statSync(p); return [name, s.mtimeMs, s.isDirectory() ? snapshot(p) : readFileSync(p, "utf8")]; });
}
test("init is idempotent, merges gitignore, renders templates and preserves user content", async () => {
  const { ctx, home, lines } = fixture(); writeFileSync(join(home, ".gitignore"), "custom/\n");
  assert.equal(await main(["init", home, "--terminal", "print"], ctx), 0);
  assert.equal(readFileSync(join(home, ".gitignore"), "utf8"), "custom/\n.state/\nmessages/\n");
  for (const p of ["rules.md", "prompts/coordinator.md", "coordinator/WATCHES.md", "coordinator/handoff-protocol.md"]) assert.ok(!readFileSync(join(home, p), "utf8").includes("{{"));
  writeFileSync(join(home, "rules.md"), "my rules"); const before = snapshot(home);
  assert.equal(await main(["init", home], ctx), 0); assert.deepEqual(snapshot(home), before);
  assert.ok(lines.some((s) => s.startsWith("kept ")));
  assert.equal(renderTemplate("{{known}} {{unknown}}", { known: "ok" }), "ok {{unknown}}");
});
test("send validates input, warns on unknown recipient and reads text, file and stdin", async () => {
  const { ctx, home, errors, lines } = fixture(); await main(["init", home], ctx);
  assert.equal(await main(["send", "L1", "x", "-m", "hi"], ctx), 2); assert.equal(errors.pop(), "set --from or PI_ORCH_ID");
  assert.equal(await main(["send", "L1", "../x", "-m", "hi", "--from", "L0"], ctx), 2);
  ctx.env.PI_ORCH_ID = "L0";
  assert.equal(await main(["send", "L1", "hello", "-m", "hi"], ctx), 0); assert.match(errors.pop()!, /unknown recipient/);
  assert.equal(readFileSync(lines.at(-1)!, "utf8"), "hi");
  const file = join(home, "body"); writeFileSync(file, "file body");
  assert.equal(await main(["send", "ALL", "hello", file], ctx), 0);
  assert.equal(await main(["send", "ALL", "hello", "-"], ctx), 0);
  assert.equal(await main(["send", "ALL", "hello", "-m", ""], ctx), 2);
  assert.equal(await main(["send", "../x", "hello", "-m", "body"], ctx), 2);
});
for (const explicitPrint of [false, true]) test(`start ${explicitPrint ? "allows explicit print" : "fails with instructions when auto falls back to print"}`, async () => {
  const { ctx, home, lines, errors } = fixture(); await main(["init", home], ctx);
  ctx.which = () => "/stub/pi-session";
  const args = explicitPrint ? ["--terminal", "print"] : [];
  assert.equal(await main(["start", "coordinator", ...args], ctx), explicitPrint ? 0 : 1);
  assert.match(lines.at(-1)!, /^cd .*'run' 'L0'/);
  if (explicitPrint) assert.deepEqual(errors, []);
  else assert.match(errors.at(-1)!, /auto.*no supported backend.*nothing was launched.*run the printed command/i);
});
for (const code of [0, 1]) test(`start reports ${code ? "an osascript error" : "an unconfirmed Terminal.app launch"}`, async () => {
  const { ctx, home, lines, errors } = fixture(); await main(["init", home], ctx);
  ctx.platform = "darwin";
  ctx.which = () => "/stub/pi-session";
  const probe = ctx.run;
  ctx.run = async (cmd, args) => cmd === "osascript"
    ? { code, stdout: "", stderr: code ? "automation denied" : "", timedOut: false }
    : probe(cmd, args);
  assert.equal(await main(["start", "coordinator", "--terminal", "terminal-app"], ctx), 1);
  assert.match(lines.at(-1)!, /^cd .*'run' 'L0'/);
  assert.match(errors.at(-1)!, code ? /osascript.*automation denied/ : /terminal-app.*confirm launch/);
});
test("start handles configured print, duplicate cwd, missing inputs and terminal failure", async () => {
  const { ctx, home, lines, errors } = fixture(); await main(["init", home, "--terminal", "print"], ctx);
  assert.equal(await main(["start", "coordinator"], ctx), 0); assert.match(lines.at(-1)!, /^cd .*PI_ORCH_ID=L0.*'run' 'L0'/);
  assert.ok(errors.some((s) => /not found/.test(s)));
  assert.equal(lines.filter((s) => s.startsWith("MCP preapproval is off;")).length, 1);
  assert.equal(await main(["start", "L9"], ctx), 1);
  ctx.run = async () => ({ code: 0, stdout: "123\n", stderr: "", timedOut: false }); ctx.readCwd = async () => home;
  assert.equal(await main(["start", "coordinator"], ctx), 1); assert.equal(errors.at(-1), `already running in ${home} (pid 123); not starting a second session`);
  ctx.run = async () => ({ code: 1, stdout: "", stderr: "fail", timedOut: false }); delete ctx.readCwd;
  assert.equal(await main(["start", "coordinator", "--terminal", "iterm"], ctx), 1); assert.equal(errors.at(-1), "pi not found");
  ctx.which = (name) => name === "pi" ? "/stub/pi" : undefined;
  assert.equal(await main(["start", "coordinator", "--terminal", "iterm"], ctx), 1); assert.match(lines.at(-1)!, /'run' 'L0'/);
  const c = loadConfig(home); c.coordinator.prompt = "missing"; saveConfig(home, c);
  assert.equal(await main(["start", "coordinator"], ctx), 1);
});
const handoffHeadings = ["Goal", "Repository", "Worktree", "Branch", "HEAD", "Dirty files", "Issue claims",
  "Open PRs or candidates", "External work", "Next step", "User constraints", "Open items", "Launch prompt", "Snapshot"];
for (const missing of ["Goal", "Snapshot"]) test(`resume explains the required format when the ${missing} section is missing`, async () => {
  const { ctx, home, errors } = fixture(); await main(["init", home], ctx);
  const c = loadConfig(home);
  c.lanes.push({ id: "L1", repo: "example/alpha", group: null, worktree: "lane", branch: "lane", prompt: "prompt.md" });
  saveConfig(home, c);
  const handoffs = join(home, ".state/handoffs"); mkdirSync(handoffs, { recursive: true });
  writeFileSync(join(handoffs, "L1.md"), handoffHeadings.filter(h => h !== missing).map(h => `## ${h}\nnone`).join("\n"));
  assert.equal(await main(["resume", "L1"], ctx), 1);
  const message = errors.at(-1)!;
  assert.match(message, missing === "Goal" ? /missing Goal/ : /JSON Snapshot section/);
  for (const heading of handoffHeadings) assert.ok(message.includes(`## ${heading}`), heading);
  assert.match(message, /fenced JSON/);
});
test("resume help shows the required handoff headings and Snapshot format", async () => {
  const { ctx, lines } = fixture();
  assert.equal(await main(["resume", "--help"], ctx), 0);
  for (const heading of handoffHeadings) assert.ok(lines.join("\n").includes(`## ${heading}`), heading);
  assert.match(lines.join("\n"), /fenced JSON/);
});
test("status is read-only, shows coordinator, missing worktrees, status and messages", async () => {
  const { ctx, home, lines } = fixture(); await main(["init", home], ctx);
  const c = loadConfig(home); c.lanes.push({ id: "L1", repo: "example/alpha", group: null, worktree: "missing", branch: "l1-test", prompt: "prompts/L1.md" }); saveConfig(home, c);
  await main(["send", "L1", "hello", "-m", "hi", "--from", "L0"], ctx);
  writeFileSync(join(home, "messages/status/L1.status"), "waiting-on test\n");
  const before = snapshot(home); assert.equal(await main(["status"], ctx), 0); assert.deepEqual(snapshot(home), before);
  assert.match(lines.at(-1)!, /L1.*example\/alpha.*l1-test.*missing.*waiting-on test.*L0-to-L1/);
});
test("add refuses an ID differing only by case before creating a worktree", async () => {
  const { ctx, home, calls } = fixture();
  const c = defaults(home, home);
  c.lanes.push({ id: "L7a", repo: "example/alpha", worktree: "lane", branch: "lane", group: null, prompt: "prompt.md" });
  saveConfig(home, c);
  const before = snapshot(home);
  assert.equal(await main(["add", "L7A", "--repo", "example/alpha"], ctx), 1);
  assert.deepEqual(calls, []);
  assert.deepEqual(snapshot(home), before);
});
test("add validation, clone errors and undo after a worktree failure", async () => {
  const { ctx, home, errors } = fixture(); await main(["init", home], ctx);
  for (const args of [["ALL", "--repo", "example/alpha"], ["L1", "--repo", "../alpha"], ["L1", "--repo", "example/alpha", "--issue", "no"], ["L1", "--repo", "example/alpha", "--group", "bad"]]) assert.equal(await main(["add", ...args], ctx), 2);
  assert.equal(await main(["add", "L1", "--repo", "example/alpha"], ctx), 1); assert.match(errors.at(-1)!, /clone it first: gh repo clone/);
  const calls: string[] = [];
  ctx.run = async (_cmd, args) => {
    calls.push(args.join(" ")); const fail = args.includes("lock");
    return { code: args.includes("show-ref") || fail ? 1 : 0, stdout: args.includes("get-url") ? "https://host/example/alpha.git\n" : "ok\n", stderr: "lock failed", timedOut: false };
  };
  assert.equal(await main(["add", "L1", "--repo", "example/alpha"], ctx), 1);
  assert.match(errors.at(-1)!, /worktree unlock .* && git -C .*worktree remove .* && git -C .*branch -D/);
  assert.ok(!calls.some((s) => /worktree (remove|unlock)/.test(s))); assert.equal(loadConfig(home).lanes.length, 0);
});
test("CLI rejects unknown options and usage", async () => {
  const { ctx } = fixture();
  for (const args of [[], ["wat"], ["--dir"], ["init", "--bad"], ["init", "--terminal", "bad"], ["status", "extra"]]) assert.equal(await main(args, ctx), 2);
  assert.equal(await main(["--help"], ctx), 0);
});

test("MCP trust defaults off, explicit opt-in is explained and reruns preserve saved values", async () => {
  const { ctx, home } = fixture();
  assert.equal(await main(["init", home], ctx), 0); assert.equal(loadConfig(home).launch.preapproveMcp, false);
  assert.equal(await main(["init", home, "--preapprove-mcp"], ctx), 0); assert.equal(loadConfig(home).launch.preapproveMcp, false);
  const other = join(home, "opt-in");
  assert.equal(await main(["init", other, "--preapprove-mcp"], ctx), 0); assert.equal(loadConfig(other).launch.preapproveMcp, true);
  assert.equal(await main(["init", other], ctx), 0); assert.equal(loadConfig(other).launch.preapproveMcp, true);
});

test("coordinator shell commands quote hostile root and message paths as single words", () => {
  const { ctx, home } = fixture();
  const root = join(home, "root' $(printf injected); space");
  const c = defaults(root, home);
  c.messages.dir = "messages' $(printf injected); space";
  const vars = templateVars(c, ctx, root);
  const watches = renderTemplate(readTemplate(ctx, "WATCHES.md"), vars);
  const coordinator = renderTemplate(readTemplate(ctx, "coordinator.md"), vars);
  const commands = watches.split("\n").map((s) => s.replace(/^# /, "")).filter((s) => s.startsWith("WATCH|")).map((s) => s.split("|").slice(4).join("|"));
  commands.push(/First turn: run `([^`]+)`/.exec(coordinator)![1]);
  const rules = renderTemplate(readTemplate(ctx, "rules.md"), vars);
  commands.push(/`(INBOX_DIR=[^`]+)`/.exec(rules)![1]);
  const expected = [[`INBOX_DIR=${join(root, c.messages.dir)}`, "$HOME/.pi/agent/bin/inbox-watch", "L0"], ["lanes", "--dir", root, "status"], ["lanes", "--dir", root, "idle-check"], ["lanes", "--dir", root, "green-prs", "--new"], ["lanes", "--dir", root, "status"], [`INBOX_DIR=${join(root, c.messages.dir)}`]];
  for (const [i, command] of commands.entries()) {
    const env = { ...process.env, HOME: home, BASH_ENV: "/dev/null", ENV: "/dev/null" };
    const syntax = spawnSync("bash", ["--noprofile", "--norc", "-n"], { input: command, env, encoding: "utf8", timeout: 10000 });
    assert.equal(syntax.status, 0, syntax.stderr);
    const words = spawnSync("python3", ["-c", "import json,shlex,sys; print(json.dumps(shlex.split(sys.argv[1])))", command], { env, encoding: "utf8", timeout: 10000 });
    assert.equal(words.status, 0, words.stderr); assert.deepEqual(JSON.parse(words.stdout), expected[i]);
  }
});
