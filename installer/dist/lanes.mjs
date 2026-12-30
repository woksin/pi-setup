#!/usr/bin/env node
// pi-setup-source-sha256: 8d35a057e5df95f50b005ace2920735118f6a52f2a9c8a2d7326dc41e56c1bad

// src/lanes/cli.ts
import { fileURLToPath as fileURLToPath3 } from "node:url";
import { realpathSync as realpathSync4 } from "node:fs";

// src/lanes/ctx.ts
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join as join2, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// src/context.ts
import { execFile, spawn } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { delimiter, join } from "node:path";
var MAX_BUFFER = 16 * 1024 * 1024;
function inherited(cmd, args, options) {
  return new Promise((resolve12) => {
    const child = spawn(cmd, args, { cwd: options.cwd, env: { ...process.env, ...options.env }, stdio: "inherit" });
    child.on("error", (error) => resolve12({ code: null, stdout: "", stderr: error.message, timedOut: false }));
    child.on("close", (code) => resolve12({ code, stdout: "", stderr: "", timedOut: false }));
  });
}
var realRun = (cmd, args, options = {}) => {
  if (options.inherit) return inherited(cmd, args, options);
  return new Promise((resolve12) => {
    const child = execFile(
      cmd,
      args,
      { cwd: options.cwd, env: { ...process.env, ...options.env }, timeout: options.timeoutMs, maxBuffer: MAX_BUFFER, encoding: "utf8" },
      (error, stdout, stderr) => {
        const failure = error;
        const code = failure ? typeof failure.code === "number" ? failure.code : null : 0;
        resolve12({
          code,
          stdout: String(stdout ?? ""),
          stderr: failure && code === null && !stderr ? failure.message : String(stderr ?? ""),
          timedOut: Boolean(failure?.killed)
        });
      }
    );
    child.stdin?.end();
  });
};
function realWhich(env) {
  return (name) => {
    for (const dir of (env.PATH ?? "").split(delimiter).filter(Boolean)) {
      const candidate = join(dir, name);
      try {
        accessSync(candidate, constants.X_OK);
        if (statSync(candidate).isFile()) return candidate;
      } catch {
      }
    }
    return void 0;
  };
}

// src/lanes/ctx.ts
function realLanesCtx() {
  const dir = dirname(realpathSync(fileURLToPath(import.meta.url)));
  const home = homedir();
  return {
    sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
    launcher: [process.execPath, dir.endsWith("/src/lanes") ? join2(dir, "cli.ts") : join2(dir, "lanes.mjs")],
    env: process.env,
    platform: process.platform,
    home,
    cwd: process.cwd(),
    now: () => /* @__PURE__ */ new Date(),
    run: realRun,
    which: realWhich(process.env),
    out: (s) => console.log(s),
    err: (s) => console.error(s),
    stdinTTY: Boolean(process.stdin.isTTY),
    readStdin: async () => {
      let text2 = "";
      for await (const chunk2 of process.stdin) text2 += chunk2;
      return text2;
    },
    templatesDir: [process.env.LANES_TEMPLATES, join2(dir, "templates"), join2(dir, "../lanes/templates")].find((p) => p && existsSync(p)) || join2(dir, "templates"),
    piAgentDir: process.env.PI_CODING_AGENT_DIR || join2(home, ".pi/agent"),
    loadModule: (p) => import(pathToFileURL(resolve(p)).href),
    realpath: realpathSync
  };
}

// src/lanes/commands/handoff.ts
import { join as join16, relative as relative4 } from "node:path";

// src/lanes/config.ts
import { existsSync as existsSync2, linkSync, mkdirSync, readFileSync, realpathSync as realpathSync2, renameSync, rmSync, statSync as statSync2, writeFileSync } from "node:fs";
import { basename, dirname as dirname2, isAbsolute, join as join4, relative, resolve as resolve3, sep } from "node:path";
import { homedir as homedir2 } from "node:os";
import { randomUUID } from "node:crypto";

// src/lanes/names.ts
import { join as join3, resolve as resolve2 } from "node:path";
var ID = "(?:[A-Z][A-Z0-9]*[a-z]?|[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)+)";
var validNewId = (s) => s.length <= 32 && /^(?:[A-Z][A-Z0-9]*[a-z]?|R-[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*)$/.test(s);
var validId = (s) => s.length <= 32 && new RegExp(`^${ID}$`).test(s);
var validRecipientId = (s) => s.length <= 32 && /^[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*$/i.test(s);
var validTopic = (s) => /^[a-z0-9][a-z0-9-]{0,47}$/.test(s);
var slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32).replace(/-$/, "") || "task";
function messageName(from, to, topic, at, collision = 1) {
  const hhmm = `${String(at.getHours()).padStart(2, "0")}${String(at.getMinutes()).padStart(2, "0")}`;
  return `${from}-to-${to}-${topic}-${hhmm}${collision > 1 ? `-${collision}` : ""}.md`;
}
function parseMessageName(name) {
  if (!name.endsWith(".md")) return void 0;
  const tokens = name.replace(/^(?:\d+-)+/, "").slice(0, -3).split("-");
  const parsed = parseDirected(tokens);
  if (parsed || tokens[0] !== "BCAST") return parsed;
  const topic = tokens.slice(1).join("-").replace(/-[0-9]{4}(?:-[0-9]+)?$/, "");
  return topic ? { from: "", to: ["BCAST"], topic } : void 0;
}
function parseDirected(tokens) {
  const k = tokens.findIndex((t) => t === "to" || t === "from");
  const start2 = k < 0 ? 0 : k + 1;
  let end = start2;
  while (end < tokens.length && messageIdToken(tokens[end])) end++;
  const topic = tokens.slice(end).join("-").replace(/-[0-9]{4}(?:-[0-9]+)?$/, "");
  if (end === start2) return legacyNamedRecipient(tokens, k);
  if (!topic) return void 0;
  if (k < 0) return { from: "", to: [tokens.slice(0, end).join("-")], topic };
  const left2 = tokens.slice(0, k);
  if (!left2.length || !left2.every(messageIdToken)) return void 0;
  const right = tokens.slice(start2, end).join("-");
  return tokens[k] === "to" ? { from: left2.join("-"), to: [right], topic } : { from: right, to: [left2.join("-")], topic };
}
function legacyNamedRecipient(tokens, k) {
  if (k < 1 || tokens[k] !== "to") return void 0;
  const left2 = tokens.slice(0, k);
  if (!left2.every(messageIdToken)) return void 0;
  const match = /^([a-z][a-z0-9]*(?:-[a-z0-9]+)*?)-((?:[01]\d|2[0-3])[0-5]\d)(?:-([a-z0-9][a-z0-9-]*))?$/.exec(tokens.slice(k + 1).join("-"));
  if (!match) return void 0;
  return { from: left2.join("-"), to: [match[1]], topic: match[3] || match[2] };
}
function messageIdToken(token) {
  return /^[A-Z]/.test(token) || /^ttys[0-9]+$/.test(token);
}
function messageTokenMatch(name, id) {
  return `-${name.replace(/\.md$/, "")}-`.includes(`-${id}-`);
}
function sessionDirFor(cwd, piAgentDir) {
  return join3(piAgentDir, "sessions", `--${resolve2(cwd).replace(/^[/\\]/, "").replace(/[/\\:]/g, "-")}--`);
}

// src/lanes/config.ts
var BACKENDS = ["auto", "terminal-app", "iterm", "tmux", "print"];
var UsageError = class extends Error {
};
function defaults(root, home, reposRoot) {
  if (!reposRoot) {
    try {
      reposRoot = JSON.parse(readFileSync(join4(home, ".pi/agent/user.json"), "utf8")).reposRoot;
    } catch {
    }
  }
  return {
    idle: { minutes: 75 },
    github: { repos: [], author: "@me", excludeLabels: [] },
    version: 1,
    reposRoot: reposRoot || dirname2(root),
    worktreesDir: "${reposRoot}/.worktrees",
    baseBranch: "origin/main",
    repos: {},
    coordinator: { id: "L0", cwd: "${root}", prompt: "prompts/coordinator.md", maxRunning: 6 },
    messages: { dir: "messages", broadcast: "ALL", retention: { mode: "archive", maxAgeDays: 14, archiveDir: "archive", archiveMaxAgeDays: null, keepUnread: true, auto: true } },
    terminal: { backend: "auto" },
    launch: { wrapper: "pi-session", preapproveMcp: false, approveProjectTrust: false, unsetEnv: ["PI_MCP_CONFIG_MODE"] },
    lanes: []
  };
}
function preapprovalDefault(templatesDir) {
  const path = join4(dirname2(templatesDir), "defaults.json");
  let text2;
  try {
    text2 = readFileSync(path, "utf8");
  } catch {
    return false;
  }
  try {
    const value = JSON.parse(text2);
    if (typeof value?.launch?.preapproveMcp !== "boolean") throw new Error("invalid launch.preapproveMcp");
    return value.launch.preapproveMcp;
  } catch (e) {
    throw new UsageError(`invalid lanes defaults: ${e.message}`);
  }
}
function validate(value, root = process.cwd(), home = homedir2()) {
  const c = value;
  const require2 = (ok, key) => {
    if (!ok) throw new UsageError(`invalid ${key}`);
  };
  const text2 = (v) => typeof v === "string" && v.length > 0;
  require2(c && typeof c === "object", "config");
  require2(c.version === 1, "version (expected 1)");
  for (const key of ["reposRoot", "worktreesDir", "baseBranch"]) require2(text2(c[key]), key);
  require2(c.repos && typeof c.repos === "object" && !Array.isArray(c.repos) && Object.values(c.repos).every(text2), "repos");
  require2(c.messages && text2(c.messages.dir), "messages.dir");
  require2(c.messages && typeof c.messages.broadcast === "string" && validId(c.messages.broadcast), "messages.broadcast");
  require2(c.messages.ackMinutes === void 0 || Number.isInteger(c.messages.ackMinutes) && c.messages.ackMinutes > 0, "messages.ackMinutes");
  require2(c.messages.ackLookbackHours === void 0 || Number.isInteger(c.messages.ackLookbackHours) && c.messages.ackLookbackHours > 0, "messages.ackLookbackHours");
  if (c.messages.retention !== void 0) {
    const r = c.messages.retention;
    require2(r && typeof r === "object" && !Array.isArray(r), "messages.retention");
    require2(["keep", "archive", "delete"].includes(r.mode), "messages.retention.mode");
    require2(Number.isInteger(r.maxAgeDays) && r.maxAgeDays >= 1, "messages.retention.maxAgeDays");
    require2(r.archiveDir === void 0 || text2(r.archiveDir), "messages.retention.archiveDir");
    require2(r.archiveMaxAgeDays === null || Number.isInteger(r.archiveMaxAgeDays) && r.archiveMaxAgeDays >= 1, "messages.retention.archiveMaxAgeDays");
    require2(typeof r.keepUnread === "boolean", "messages.retention.keepUnread");
    require2(typeof r.auto === "boolean", "messages.retention.auto");
    archiveDir(c, root, home);
  }
  const reservedIds = ["all", c.messages.broadcast.toLowerCase()];
  require2(c.coordinator && typeof c.coordinator.id === "string" && validId(c.coordinator.id) && !reservedIds.includes(c.coordinator.id.toLowerCase()), "coordinator.id");
  require2(text2(c.coordinator.cwd), "coordinator.cwd");
  require2(text2(c.coordinator.prompt), "coordinator.prompt");
  if (c.coordinator.maxRunning === void 0) c.coordinator.maxRunning = 6;
  require2(Number.isInteger(c.coordinator.maxRunning) && c.coordinator.maxRunning > 0, "coordinator.maxRunning");
  require2(c.terminal && BACKENDS.includes(c.terminal.backend), "terminal.backend");
  require2(c.launch && text2(c.launch.wrapper), "launch.wrapper");
  require2(typeof c.launch.preapproveMcp === "boolean", "launch.preapproveMcp");
  require2(c.launch.approveProjectTrust === void 0 || typeof c.launch.approveProjectTrust === "boolean", "launch.approveProjectTrust");
  require2(c.launch.coordinatorModel === void 0 || text2(c.launch.coordinatorModel), "launch.coordinatorModel");
  require2(c.launch.laneModel === void 0 || text2(c.launch.laneModel), "launch.laneModel");
  require2(Array.isArray(c.launch.unsetEnv) && c.launch.unsetEnv.every((s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s)), "launch.unsetEnv");
  if (c.idle !== void 0) require2(c.idle && Number.isInteger(c.idle.minutes) && c.idle.minutes > 0, "idle.minutes");
  if (c.github !== void 0) {
    require2(c.github && Array.isArray(c.github.repos) && c.github.repos.every((r) => typeof r === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(r)), "github.repos");
    require2(typeof c.github.author === "string" && /^@?[A-Za-z0-9-]+$/.test(c.github.author), "github.author");
    require2(Array.isArray(c.github.excludeLabels) && c.github.excludeLabels.every(text2), "github.excludeLabels");
  }
  require2(Array.isArray(c.lanes), "lanes");
  const ids = /* @__PURE__ */ new Set([c.coordinator.id.toLowerCase(), ...reservedIds]);
  for (const [i, lane] of c.lanes.entries()) {
    const key = `lanes.${i}`;
    require2(lane && typeof lane.id === "string" && validId(lane.id) && !ids.has(lane.id.toLowerCase()), `${key}.id`);
    ids.add(lane.id.toLowerCase());
    require2(absentCwdIdentity(lane, lane.repo) || typeof lane.repo === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(lane.repo), `${key}.repo`);
    require2(absentCwdIdentity(lane, lane.branch) || text2(lane.branch), `${key}.branch`);
    require2(text2(lane.prompt), `${key}.prompt`);
    require2(text2(lane.worktree) && !/[\\/]/.test(lane.worktree) && ![".", ".."].includes(lane.worktree), `${key}.worktree`);
    require2(lane.group === null || typeof lane.group === "string" && validId(lane.group) && !["ALL", c.messages.broadcast].includes(lane.group), `${key}.group`);
    require2(lane.issue === void 0 || Number.isInteger(lane.issue) && lane.issue > 0, `${key}.issue`);
    require2(lane.goal === void 0 || text2(lane.goal), `${key}.goal`);
    require2(lane.model === void 0 || text2(lane.model), `${key}.model`);
    validateHierarchyFields(lane, c, key);
  }
  validateHierarchy(c, root, home);
}
function requireField(ok, key) {
  if (!ok) throw new UsageError(`invalid ${key}`);
}
function absentCwdIdentity(lane, value) {
  return lane.cwd !== void 0 && value === void 0;
}
function validParent(lane, c) {
  if (lane.parent === void 0 || lane.parent === c.coordinator.id) return true;
  return c.lanes.some((parent) => parent.id === lane.parent && (lane.retired || !parent.retired));
}
function validOrchestratorParent(lane, c) {
  if (lane.role !== "repo-orch") return true;
  return lane.parent === void 0 || lane.parent === c.coordinator.id;
}
function validateHierarchyFields(lane, c, key) {
  requireField(lane.role === void 0 || ["lane", "repo-orch", "sub-orch"].includes(lane.role), `${key}.role`);
  requireField(lane.orchestrates === void 0 || lane.role === "repo-orch" && Array.isArray(lane.orchestrates) && lane.orchestrates.every(validRepo), `${key}.orchestrates`);
  requireField(lane.retired === void 0 || typeof lane.retired === "boolean", `${key}.retired`);
  requireField(validStateFile(lane.stateFile), `${key}.stateFile`);
  requireField(validClosed(lane.closed), `${key}.closed`);
  requireField(lane.cwd === void 0 || typeof lane.cwd === "string" && isAbsolute(lane.cwd), `${key}.cwd`);
  requireField(validParent(lane, c), `${key}.parent`);
  requireField(validOrchestratorParent(lane, c), `${key}.parent`);
}
function validClosed(value) {
  return value === void 0 || value !== null && typeof value === "object" && typeof value.reason === "string" && typeof value.by === "string" && validId(value.by) && typeof value.at === "string" && Number.isFinite(Date.parse(value.at));
}
function validStateFile(value) {
  return value === void 0 || typeof value === "string" && value.length > 0;
}
function validateHierarchy(c, root, home) {
  const active = c.lanes.filter((l) => !l.retired);
  requireField(new Set(active.map((l) => laneDir(l, c, root, { home }))).size === active.length, "duplicate worktree");
  const repos = active.flatMap(orchestratedRepos).map((repo) => repo.toLowerCase());
  requireField(new Set(repos).size === repos.length, "duplicate repo-orch");
  for (const lane of active) validateParentChain(lane, c);
}
function validateParentChain(lane, c) {
  const seen = /* @__PURE__ */ new Set([lane.id]);
  let parent = effectiveParent(lane, c);
  while (parent !== c.coordinator.id) {
    requireField(!seen.has(parent), "parent cycle");
    seen.add(parent);
    const next = c.lanes.find((l) => l.id === parent);
    requireField(next, "parent");
    parent = effectiveParent(next, c);
  }
}
function expand(value, c, root, home, base = root) {
  let out = value;
  for (let n = 0; n < 8; n++) {
    const next = out.replace(/\$\{(root|reposRoot|worktreesDir)\}/g, (_, key) => key === "root" ? root : c[key]);
    if (next === out) break;
    out = next;
  }
  if (/\$\{/.test(out)) throw new UsageError(`invalid path expansion: ${value}`);
  if (out === "~" || out.startsWith("~/")) out = join4(home, out.slice(2));
  return isAbsolute(out) ? resolve3(out) : resolve3(base, out);
}
function laneDir(lane, c, root, ctx) {
  return lane.cwd ?? join4(expand(c.worktreesDir, c, root, ctx.home), lane.worktree);
}
function physicalPath(path) {
  if (existsSync2(path)) return realpathSync2(path);
  const parent = dirname2(path);
  return parent === path ? path : join4(physicalPath(parent), basename(path));
}
function archiveBelow(dir, destination) {
  const path = relative(dir, destination);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path) && path.split(sep)[0] !== "status";
}
function archiveDir(c, root, home) {
  try {
    const value = c.messages.retention?.archiveDir ?? "archive";
    const dir = expand(c.messages.dir, c, root, home);
    const destination = expand(value, c, root, home, dir);
    if (value.split(/[\\/]/).includes("..") || !archiveBelow(dir, destination) || !archiveBelow(physicalPath(dir), physicalPath(destination))) {
      throw new Error("must be below messages.dir and outside status/");
    }
    return destination;
  } catch (e) {
    throw new UsageError(`invalid messages.retention.archiveDir: ${e.message}`);
  }
}
var defaultDirPath = (home) => join4(home, ".local/share/pi-setup/lanes/default-dir");
function upwardRoot(start2) {
  for (let at = resolve3(start2); ; at = dirname2(at)) {
    if (existsSync2(join4(at, "lanes.json"))) return at;
    if (dirname2(at) === at) return;
  }
}
async function mainCheckoutRoot({ cwd, env, run: run2 }) {
  try {
    const r = await run2("git", ["rev-parse", "--is-inside-work-tree", "--path-format=absolute", "--git-common-dir"], { cwd, env, timeoutMs: 3e3 });
    if (r.code !== 0 || r.timedOut) return;
    const inside = /^true\r?\n/.exec(r.stdout);
    if (!inside) return;
    const common = r.stdout.slice(inside[0].length).replace(/\r?\n$/, "");
    if (isAbsolute(common) && basename(common) === ".git") return upwardRoot(dirname2(common));
  } catch {
  }
}
function savedRoot(home) {
  try {
    const path = defaultDirPath(home);
    if (!statSync2(path).isFile()) return;
    const root = readFileSync(path, "utf8").replace(/\n$/, "");
    if (isAbsolute(root) && statSync2(join4(root, "lanes.json")).isFile()) return root;
  } catch {
  }
}
function findLocalRoot(dir, { cwd, env }) {
  const explicit = dir || env.LANES_DIR;
  return explicit ? resolve3(cwd, explicit) : upwardRoot(cwd);
}
async function findRoot(dir, ctx) {
  const root = findLocalRoot(dir, ctx) ?? await mainCheckoutRoot(ctx) ?? savedRoot(ctx.home);
  if (root) return root;
  throw new UsageError("lanes.json not found in this directory, the main Git checkout, their parents, or the saved default; use --dir <dir>, set LANES_DIR, or run lanes init <dir>");
}
function rememberRoot(root, ctx, replace = false) {
  const path = defaultDirPath(ctx.home);
  if (replace ? savedRoot(ctx.home) === root : existsSync2(path)) return;
  const tmp = join4(dirname2(path), `.default-dir-${randomUUID()}.tmp`);
  try {
    mkdirSync(dirname2(path), { recursive: true });
    writeFileSync(tmp, `${root}
`, { flag: "wx", mode: 384 });
    if (replace) renameSync(tmp, path);
    else linkSync(tmp, path);
  } catch (e) {
    if (replace) ctx.err(`could not save the default lanes directory: ${e.message}`);
  } finally {
    try {
      rmSync(tmp, { force: true });
    } catch {
    }
  }
}
function loadConfig(root) {
  let c;
  try {
    c = JSON.parse(readFileSync(join4(root, "lanes.json"), "utf8"));
  } catch (e) {
    throw new UsageError(`invalid lanes.json: ${e.message}`);
  }
  validate(c, root);
  return c;
}
function saveConfig(root, c) {
  validate(c, root);
  const tmp = join4(root, `.lanes-${randomUUID()}.tmp`);
  writeFileSync(tmp, `${JSON.stringify(c, null, 2)}
`, { flag: "wx" });
  renameSync(tmp, join4(root, "lanes.json"));
}
function validRepo(value) {
  return typeof value === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value) && !value.split("/").some((part) => [".", ".."].includes(part));
}
function orchestratedRepos(lane) {
  return lane.role === "repo-orch" ? [...new Set([lane.repo, ...lane.orchestrates ?? []].filter((repo) => Boolean(repo)))] : [];
}
function repoOrchestrator(c, repo) {
  return repo ? c.lanes.find((l) => !l.retired && orchestratedRepos(l).some((r) => r.toLowerCase() === repo.toLowerCase())) : void 0;
}
function effectiveParent(lane, c) {
  return lane.parent ?? (lane.role === "repo-orch" ? c.coordinator.id : repoOrchestrator(c, lane.repo)?.id ?? c.coordinator.id);
}
function laneTree(c, all = false) {
  const lanes = c.lanes.filter((l) => all || !l.retired);
  const rows = [];
  const visit = (parent, depth) => {
    for (const lane of lanes.filter((l) => effectiveParent(l, c) === parent)) {
      rows.push({ lane, depth });
      visit(lane.id, depth + 1);
    }
  };
  visit(c.coordinator.id, 0);
  return rows;
}

// src/lanes/reap/files.ts
import { mkdirSync as mkdirSync2, readFileSync as readFileSync2, readdirSync, renameSync as renameSync2, statSync as statSync3, writeFileSync as writeFileSync2 } from "node:fs";
import { randomUUID as randomUUID2 } from "node:crypto";
import { dirname as dirname3, join as join5 } from "node:path";
function optionalText(path) {
  try {
    return readFileSync2(path, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return void 0;
    throw new Error(`cannot read ${path}`);
  }
}
function jsonFiles(dir) {
  let names;
  try {
    names = readdirSync(dir);
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw new Error(`cannot read ${dir}`);
  }
  return names.filter((n) => n.endsWith(".json")).map((n) => {
    try {
      const value = JSON.parse(readFileSync2(join5(dir, n), "utf8"));
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
      return value;
    } catch {
      throw new Error(`cannot read ${join5(dir, n)}`);
    }
  });
}
function mtime(path) {
  return statSync3(path).mtimeMs;
}
function atomicJson(path, value) {
  mkdirSync2(dirname3(path), { recursive: true });
  const tmp = `${path}.${randomUUID2()}.tmp`;
  writeFileSync2(tmp, `${JSON.stringify(value, null, 2)}
`, { flag: "wx" });
  renameSync2(tmp, path);
}

// src/lanes/reap/signals.ts
import { join as join13 } from "node:path";

// src/lanes/reap/tree.ts
import { createHash } from "node:crypto";
import { lstatSync, readFileSync as readFileSync3, readlinkSync } from "node:fs";
import { isAbsolute as isAbsolute2, relative as relative2, resolve as resolve4 } from "node:path";
function changedPaths(status2) {
  const records = status2.split("\0");
  const paths = [];
  for (let i = 0; i < records.length; i++) {
    const record2 = records[i];
    if (!record2) continue;
    if (!/^[ MADRCU?!]{2} /.test(record2)) throw new Error("git status paths unknown");
    paths.push(record2.slice(3));
    if (/[RC]/.test(record2.slice(0, 2))) paths.push(renameSource(records[++i]));
  }
  return [...new Set(paths)].sort();
}
function renameSource(path) {
  if (!path) throw new Error("git rename source unknown");
  return path;
}
function below(cwd, path) {
  const full = resolve4(cwd, path);
  const rel = relative2(cwd, full);
  if (!rel) throw new Error("git path outside worktree");
  if (rel.startsWith("..") || isAbsolute2(rel)) throw new Error("git path outside worktree");
  return full;
}
function contents(path) {
  let stat2;
  try {
    stat2 = lstatSync(path);
  } catch (e) {
    if (e.code === "ENOENT") return "<missing>";
    throw e;
  }
  if (stat2.isSymbolicLink()) return `symlink:${readlinkSync(path)}`;
  if (!stat2.isFile()) throw new Error("dirty directory/submodule contents unknown");
  return Buffer.concat([Buffer.from(`mode:${stat2.mode}:`), readFileSync3(path)]);
}
function treeDigest(input) {
  const hash = createHash("sha256").update(input.status).update(input.diff);
  for (const path of input.paths) hash.update(JSON.stringify(path)).update(contents(below(input.cwd, path)));
  return hash.digest("hex");
}
function commitList(text2) {
  const commits = text2.trim().split(/\s+/).filter(Boolean);
  if (!commits.every((sha2) => /^[a-f0-9]{40,64}$/.test(sha2))) throw new Error("unpushed commits unknown");
  return commits;
}

// src/lanes/reap/git.ts
function succeeded(probe) {
  return !probe.code && !probe.timedOut;
}
function validHead(head) {
  return succeeded(head) && /^[a-f0-9]{40,64}$/.test(head.stdout.trim());
}
function mergedAtHead(prs, head) {
  if (!succeeded(prs)) return void 0;
  try {
    const rows = JSON.parse(prs.stdout);
    if (Array.isArray(rows)) return rows.some((p) => p.headRefOid === head);
  } catch {
  }
  return void 0;
}
async function gitEvidence(ctx, lane, cwd) {
  const run2 = (args) => ctx.run("git", ["--no-optional-locks", "-C", cwd, ...args], { timeoutMs: 4e3 });
  const head = await run2(["rev-parse", "HEAD"]);
  const status2 = await run2(["status", "--porcelain=v1", "--untracked-files=all", "-z"]);
  if (!validHead(head) || !succeeded(status2)) return { error: "git HEAD/status unknown" };
  const ahead = await run2(["rev-list", "HEAD", "--not", "--remotes"]);
  const diff = await run2(["diff", "--binary", "HEAD"]);
  if (!succeeded(ahead) || !succeeded(diff)) return { error: "git unpushed/tree evidence unknown" };
  const unpushed = commitList(ahead.stdout);
  const paths = changedPaths(status2.stdout);
  const digest = treeDigest({ cwd, paths, status: status2.stdout, diff: diff.stdout });
  const prs = lane.repo && lane.branch ? await ctx.run("gh", [
    "pr",
    "list",
    "--repo",
    lane.repo,
    "--head",
    lane.branch,
    "--state",
    "merged",
    "--json",
    "headRefOid"
  ], { cwd, timeoutMs: 5e3 }) : void 0;
  return {
    head: head.stdout.trim(),
    dirty: Boolean(status2.stdout.trim()),
    merged: prs ? mergedAtHead(prs, head.stdout.trim()) : void 0,
    ahead: unpushed.length,
    status: status2.stdout,
    paths,
    unpushed,
    digest
  };
}

// src/lanes/reap/process.ts
import { readFileSync as readFileSync4 } from "node:fs";
import { join as join6, normalize } from "node:path";

// src/lanes/reap/foreground.ts
function processTable(text2) {
  const rows = [];
  for (const line of text2.split("\n").filter((l) => l.trim())) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/.exec(line);
    if (!match) return void 0;
    rows.push({ pid: Number(match[1]), ppid: Number(match[2]), pgid: Number(match[3]), command: match[4] });
  }
  if (new Set(rows.map((row) => row.pid)).size !== rows.length) return void 0;
  return rows;
}
function ancestors(pid, table) {
  const family = /* @__PURE__ */ new Set();
  let current = table.get(pid);
  while (current && !family.has(current.pid)) {
    family.add(current.pid);
    current = table.get(current.ppid);
  }
  return family;
}
function expectedForeground(pid, pgid, text2) {
  const rows = processTable(text2);
  if (!rows) return false;
  const table = new Map(rows.map((row) => [row.pid, row]));
  const pi = table.get(pid);
  if (pi?.pgid !== pgid) return false;
  if (!/^(?:\S*\/)?pi(?:\s|$)/.test(pi.command)) return false;
  const parents = ancestors(pid, table);
  return rows.filter((row) => row.pgid === pgid).every((row) => parents.has(row.pid) || ancestors(row.pid, table).has(pid));
}

// src/lanes/reap/work.ts
import { basename as basename2 } from "node:path";
function workCommand(command) {
  const words = command.trim().replace(/["']/g, "").split(/\s+/);
  const executable = basename2(words[0] || "");
  if (/^(dotnet|msbuild|vstest(?:\.console)?|testhost|cargo|make|gmake|vitest|jest)(?:\.exe)?$/i.test(executable)) return true;
  if (/(?:^|\s)(?:\S*\/)?pi-phase\s+run\b/.test(command)) return true;
  if (/^(node|nodejs|npm|npx|yarn|pnpm)$/.test(executable)) {
    return words.slice(1).some((word) => /^(test|build|vitest|jest)(?::[\w-]+)?$/.test(word) || /(?:^|\/)(vitest|jest)(?:\.[cm]?js)?$/.test(word));
  }
  if (/^python(?:\d+(?:\.\d+)?)?$/.test(executable)) return /\s-m\s+(pytest|unittest)\b/.test(command);
  return executable === "docker" && /\s(?:build|buildx\s+build)\b/.test(command);
}
function commandKind(command) {
  const check = command.replace(/^# pi-jobs [^:]*:\s*/, "");
  if (workCommand(check)) return "work";
  return helperKind(check);
}
function helperKind(command) {
  if (/(?:^|[\s/])inbox-watch(?:\s|$)/.test(command)) return "inbox-watch";
  if (/(?:^|[\s/])(?:chrome-devtools-mcp|cs-mcp|mcp-server[\w.-]*|mcp-remote|@modelcontextprotocol(?:\/[\w.-]+)?)(?:@[\w.-]+)?(?:\s|$)/.test(command)) return "mcp";
  if (/(?:^|[\s/])job_watch(?:\s|$)/.test(command) || /(?:^|[\s/])gh\s+run\s+watch\b/.test(command)) return "watch";
  if (/^(?:\S*\/)?-?(?:bash|zsh|sh|fish)(?:\s+-[il]+)*$/.test(command.trim())) return "shell";
  return "other";
}
function cpuTime(value) {
  const [days, clock] = value.includes("-") ? value.split("-") : ["0", value];
  const seconds = clock.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  return Number(days) * 86400 + seconds;
}
async function processInventory(ctx) {
  if (ctx.processInventory) return ctx.processInventory();
  const ps = await ctx.run("ps", ["-A", "-o", "pid=,ppid=,time=,command="], { timeoutMs: 4e3 });
  if (ps.code !== 0 || ps.timedOut) throw new Error("process descendants unknown");
  const lines = ps.stdout.trim().split("\n").filter(Boolean);
  if (lines.length > 2e4) throw new Error("process descendants inventory too large");
  return lines.map(parseSample);
}
function parseSample(line) {
  const match = /^(\d+)\s+(\d+)\s+([\d:.\-]+)\s+(.+)$/.exec(line.trim());
  if (!match) throw new Error("process descendants malformed");
  return { pid: Number(match[1]), ppid: Number(match[2]), cpuSeconds: cpuTime(match[3]), command: match[4] };
}
function descendants(pid, inventory3) {
  const owned2 = /* @__PURE__ */ new Set([pid]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of inventory3) {
      if (!owned2.has(row.ppid) || owned2.has(row.pid)) continue;
      owned2.add(row.pid);
      changed = true;
    }
  }
  return inventory3.filter((row) => row.pid !== pid && owned2.has(row.pid));
}
async function ownedPhase(cwd, ctx) {
  const phase = ctx.which("pi-phase");
  if (!phase) return false;
  const result2 = await ctx.run(phase, ["status"], { timeoutMs: 4e3 });
  if (result2.code !== 0 || result2.timedOut) throw new Error("pi-phase status unknown");
  return result2.stdout.split("\n").some((line) => {
    const match = / pid=\d+ cwd=(.+) elapsed=\d+s (?:running|orphan-group)\b/.exec(line);
    return match !== null && (match[1] === "?" || match[1] === cwd || match[1].startsWith(cwd + "/"));
  });
}
async function childWork(pid, cwd, ctx) {
  const children = descendants(pid, await processInventory(ctx));
  const kinds = children.map((row) => commandKind(row.command));
  const helpers = kinds.filter((kind) => kind !== "work");
  if (kinds.includes("work") || await ownedPhase(cwd, ctx)) return { busy: true, helpers };
  if (!children.length) return { busy: false, helpers };
  await (ctx.sleep ? ctx.sleep(1e3) : new Promise((done) => setTimeout(done, 1e3)));
  const second = descendants(pid, await processInventory(ctx));
  const busy = second.some((row) => {
    const before = children.find((first) => first.pid === row.pid && first.ppid === row.ppid && first.command === row.command);
    return before !== void 0 && row.cpuSeconds - before.cpuSeconds >= 0.05;
  });
  return { busy, helpers };
}

// src/lanes/reap/process.ts
function absolute(ctx, path) {
  return normalize(ctx.realpath(path));
}
function requireProbe(result2, message) {
  if (result2.code !== 0 || result2.timedOut) throw new Error(message);
}
async function processCwd(ctx, pid) {
  if (ctx.readCwd) return canonicalCwd(ctx, await ctx.readCwd(pid));
  const token = String(pid);
  const probe = ctx.platform === "darwin" ? await ctx.run("lsof", ["-a", "-p", token, "-d", "cwd", "-Fn"], { timeoutMs: 4e3 }) : await ctx.run("readlink", [`/proc/${token}/cwd`], { timeoutMs: 4e3 });
  requireProbe(probe, "pi cwd unknown");
  const cwd = ctx.platform === "darwin" ? probe.stdout.split("\n").find((l) => l.startsWith("n"))?.slice(1) : probe.stdout.trim();
  return canonicalCwd(ctx, cwd);
}
async function processIds(ctx, cwd) {
  const probe = await ctx.run("pgrep", ["-x", "pi"], { timeoutMs: 4e3 });
  if (probe.timedOut || ![0, 1].includes(probe.code)) throw new Error("pi process list unknown");
  const tokens = probe.stdout.trim().split(/\s+/).filter(Boolean);
  const ids = [];
  for (const token of tokens) {
    if (!/^\d+$/.test(token)) throw new Error("pi process list malformed");
    const pid = Number(token);
    if (await processCwd(ctx, pid) === cwd) ids.push(pid);
  }
  return ids;
}
async function busyChildren(s, ctx) {
  const work = await childWork(s.pid, s.cwd, ctx);
  s.helpers = work.helpers;
  if (work.busy) s.keeps.push("busy child process");
}
async function openJobs(s, ctx) {
  const files = await ctx.run("lsof", ["-p", String(s.pid), "-Fn"], { timeoutMs: 4e3 });
  requireProbe(files, "open files unknown");
  const jobs = files.stdout.split("\n").filter((l) => l.startsWith("n" + join6(ctx.piAgentDir, "jobs") + "/"));
  for (const path of jobs) {
    const header = readFileSync4(path.slice(1), "utf8").split("\n", 1)[0];
    const kind = commandKind(header);
    if (kind === "work" || kind === "other") s.keeps.push("job/watch running (log open)");
    else (s.helpers ??= []).push(kind);
  }
}
async function foreground(s, ctx) {
  const tty = await ctx.run("ps", ["-o", "tty=", "-p", String(s.pid)], { timeoutMs: 4e3 });
  requireProbe(tty, "TTY unknown");
  s.tty = tty.stdout.trim();
  if (!/^[A-Za-z0-9/]+$/.test(s.tty)) throw new Error("foreground not the expected pi (no TTY)");
  const group = await ctx.run("ps", ["-o", "pgid=,tpgid=", "-p", String(s.pid)], { timeoutMs: 4e3 });
  requireProbe(group, "foreground unknown");
  const ids = /^\s*([1-9]\d*)\s+([1-9]\d*)\s*$/.exec(group.stdout);
  if (!ids || ids[1] !== ids[2]) throw new Error("foreground not the expected pi");
  const fg = await ctx.run("ps", ["-A", "-o", "pid=,ppid=,pgid=,command="], { timeoutMs: 4e3 });
  requireProbe(fg, "foreground unknown");
  if (!expectedForeground(s.pid, Number(ids[1]), fg.stdout)) throw new Error("foreground not the expected pi");
}
async function processEvidence(s, ctx) {
  await busyChildren(s, ctx);
  await openJobs(s, ctx);
  s.procStart = await processStart(s.pid, ctx);
  await foreground(s, ctx);
}
async function processStart(pid, ctx) {
  const start2 = await ctx.run("ps", ["-p", String(pid), "-o", "lstart="], { timeoutMs: 4e3 });
  requireProbe(start2, "process start unknown");
  const value = start2.stdout.trim();
  if (!value) throw new Error("process start unknown");
  return value;
}
function canonicalCwd(ctx, cwd) {
  if (!cwd) throw new Error("pi cwd unknown");
  return absolute(ctx, cwd);
}

// src/lanes/reap/session.ts
import { readFileSync as readFileSync5, readdirSync as readdirSync3 } from "node:fs";
import { isAbsolute as isAbsolute3, join as join8 } from "node:path";

// src/lanes/sessions.ts
import { closeSync, openSync, readSync, readdirSync as readdirSync2, statSync as statSync4 } from "node:fs";
import { join as join7 } from "node:path";

// src/lanes/processes.ts
async function runningPi(ctx) {
  const result2 = await ctx.run("pgrep", ["-x", "pi"], { timeoutMs: 1e4 });
  if (result2.code !== 0) return [];
  const found = [];
  for (const token of result2.stdout.trim().split(/\s+/)) {
    if (!/^\d+$/.test(token)) continue;
    const pid = Number(token);
    const cwd = await processCwd2(ctx, pid);
    if (cwd) {
      try {
        found.push({ pid, cwd: ctx.realpath(cwd) });
      } catch {
      }
    }
  }
  return found;
}
async function checkedProcess(ctx, pid) {
  try {
    const cwd = await checkedCwd(ctx, pid);
    if (cwd) return { pid, cwd: ctx.realpath(cwd), ok: true };
  } catch {
  }
  return { pid, cwd: "", ok: false };
}
function piPids(text2) {
  const pids = [];
  let ok = true;
  for (const line of text2.split("\n").filter((s) => s.trim())) {
    const match = /^\s*(\d+)\s+(.+?)\s*$/.exec(line);
    if (!match) {
      ok = false;
      continue;
    }
    if (match[2] === "pi") pids.push(Number(match[1]));
  }
  return { pids, ok };
}
async function probeInBatches(values, probe) {
  const results = [];
  let next = 0;
  async function worker() {
    while (next < values.length) {
      const index = next++;
      results[index] = await probe(values[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, values.length) }, () => worker()));
  return results;
}
async function runningPiChecked(ctx) {
  try {
    const result2 = await ctx.run("ps", ["-axo", "pid=,comm="], { timeoutMs: 2e3 });
    if (result2.timedOut || result2.code !== 0) return { ok: false, procs: [] };
    const parsed = piPids(result2.stdout);
    const checked = await probeInBatches(parsed.pids, (pid) => checkedProcess(ctx, pid));
    return { ok: parsed.ok && checked.every((p) => p.ok), procs: checked.map(({ pid, cwd }) => ({ pid, cwd })) };
  } catch {
    return { ok: false, procs: [] };
  }
}
async function checkedCwd(ctx, pid) {
  if (ctx.readCwd) return ctx.readCwd(pid);
  const r = ctx.platform === "darwin" ? await ctx.run("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], { timeoutMs: 2e3 }) : await ctx.run("readlink", [`/proc/${pid}/cwd`], { timeoutMs: 2e3 });
  if (r.code !== 0 || r.timedOut) return void 0;
  return ctx.platform === "darwin" ? r.stdout.split("\n").find((s) => s.startsWith("n"))?.slice(1) : r.stdout.trim();
}
async function ttyOf(ctx, pid) {
  const r = await ctx.run("ps", ["-o", "tty=", "-p", String(pid)], { timeoutMs: 1e4 });
  const tty = r.stdout.trim();
  return r.code === 0 && /^[A-Za-z0-9/]+$/.test(tty) ? tty : void 0;
}
async function processCwd2(ctx, pid) {
  if (ctx.readCwd) return ctx.readCwd(pid);
  const r = ctx.platform === "darwin" ? await ctx.run("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], { timeoutMs: 1e4 }) : await ctx.run("readlink", [`/proc/${pid}/cwd`], { timeoutMs: 1e4 });
  if (r.code !== 0 || r.timedOut) return void 0;
  return ctx.platform === "darwin" ? r.stdout.split("\n").find((s) => s.startsWith("n"))?.slice(1) : r.stdout.trim();
}
async function foregroundPi(ctx, tty, pid, cwd) {
  if (!/^[A-Za-z0-9/]+$/.test(tty)) return false;
  const r = await ctx.run("ps", ["-t", tty, "-o", "pid=,stat=,comm="], { timeoutMs: 1e4 });
  const matches = r.code === 0 && !r.timedOut && r.stdout.split("\n").some((line) => {
    const m = /^\s*(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(line);
    return m && Number(m[1]) === pid && m[2].includes("+") && m[3].split("/").at(-1) === "pi";
  });
  if (!matches) return false;
  try {
    const current = await processCwd2(ctx, pid);
    return Boolean(current && ctx.realpath(current) === ctx.realpath(cwd));
  } catch {
    return false;
  }
}
async function descendants2(ctx, rootPid) {
  const r = await ctx.run("ps", ["-A", "-o", "pid=,ppid=,command="], { timeoutMs: 1e4 });
  if (r.code !== 0) throw new Error("cannot inspect process descendants");
  const rows = r.stdout.split("\n").flatMap((line) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line);
    return m ? [{ pid: Number(m[1]), parent: Number(m[2]), command: m[3] }] : [];
  });
  const ids = /* @__PURE__ */ new Set([rootPid]);
  for (let changed = true; changed; ) {
    changed = false;
    for (const row of rows) if (ids.has(row.parent) && !ids.has(row.pid)) {
      ids.add(row.pid);
      changed = true;
    }
  }
  return rows.filter((r2) => r2.pid !== rootPid && ids.has(r2.pid)).map((r2) => r2.command);
}
function ancestorRows(text2) {
  const rows = /* @__PURE__ */ new Map();
  for (const line of text2.split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
    if (match) rows.set(Number(match[1]), { pid: Number(match[1]), parent: Number(match[2]), comm: match[3] });
  }
  return rows;
}
function nearestPi(rows, startPid) {
  const visited = /* @__PURE__ */ new Set();
  let pid = startPid;
  for (let hops = 0; hops < 64; hops++) {
    if (visited.has(pid)) return void 0;
    visited.add(pid);
    const row = rows.get(pid);
    if (!row) return void 0;
    if (row.comm.split("/").at(-1) === "pi") return row.pid;
    pid = row.parent;
  }
  return void 0;
}
async function ancestorChain(ctx, startPid = process.pid) {
  try {
    const result2 = await ctx.run("ps", ["-A", "-o", "pid=,ppid=,comm="], { timeoutMs: 1e4 });
    if (result2.code !== 0 || result2.timedOut) return void 0;
    return nearestPi(ancestorRows(result2.stdout), startPid);
  } catch {
    return void 0;
  }
}
async function alive(ctx, pid) {
  return (await ctx.run("ps", ["-p", String(pid)], { timeoutMs: 1e4 })).code === 0;
}

// src/lanes/sessions.ts
function laneTarget(id, c, root, ctx) {
  const coordinator = id === "coordinator" || id === c.coordinator.id;
  const lane = c.lanes.find((l) => l.id === id);
  if (!coordinator && !lane) throw new Error(`lane not found: ${id}`);
  const cwd = coordinator ? expand(c.coordinator.cwd, c, root, ctx.home) : laneDir(lane, c, root, ctx);
  return { id: coordinator ? c.coordinator.id : id, cwd, coordinator, lane };
}
function isChildSession(path) {
  try {
    const fd = openSync(path, "r");
    try {
      const bytes = Buffer.alloc(16 * 1024);
      const n = readSync(fd, bytes, 0, bytes.length, 0);
      const end = bytes.subarray(0, n).indexOf(10);
      const header = JSON.parse(bytes.toString("utf8", 0, end < 0 ? n : end));
      return header?.type === "session" && Boolean(header.parentSession);
    } finally {
      closeSync(fd);
    }
  } catch {
    return false;
  }
}
function idleMinutes(cwd, ctx, { mainOnly = false } = {}) {
  try {
    const dir = sessionDirFor(cwd, ctx.piAgentDir);
    let latest = -Infinity;
    for (const name of readdirSync2(dir)) {
      const path = join7(dir, name);
      const st = statSync4(path);
      if (!st.isFile() || st.mtimeMs <= latest) continue;
      if (!mainOnly || !isChildSession(path)) latest = st.mtimeMs;
    }
    return latest === -Infinity ? void 0 : Math.max(0, Math.floor((ctx.now().getTime() - latest) / 6e4));
  } catch {
    return void 0;
  }
}
async function piIn(cwd, ctx) {
  const processes = await runningPi(ctx);
  try {
    return processes.find((p) => p.cwd === ctx.realpath(cwd))?.pid;
  } catch {
    return void 0;
  }
}

// src/lanes/reap/session-scan.ts
import { createReadStream, statSync as statSync5 } from "node:fs";
import { createInterface } from "node:readline";
var INCOMPLETE = "session scan incomplete";
async function scanSession(path, consume, limits = { bytes: 256 * 1024 * 1024, milliseconds: 5e3 }) {
  if (statSync5(path).size > limits.bytes) throw new Error(INCOMPLETE);
  const input = createReadStream(path, { end: limits.bytes - 1 });
  const lines = createInterface({ input, crlfDelay: Infinity });
  const deadline = performance.now() + limits.milliseconds;
  const timer = setTimeout(() => input.destroy(new Error(INCOMPLETE)), limits.milliseconds);
  try {
    for await (const line of lines) {
      if (performance.now() >= deadline) throw new Error(INCOMPLETE);
      if (line.trim()) consume(line);
    }
    if (performance.now() >= deadline) throw new Error(INCOMPLETE);
    if (statSync5(path).size > input.bytesRead) throw new Error(INCOMPLETE);
  } finally {
    clearTimeout(timer);
    lines.close();
    input.destroy();
  }
}

// src/lanes/reap/subagent-completions.ts
function text(content) {
  if (typeof content === "string") return content;
  return Array.isArray(content) ? content.filter((part) => part.type === "text").map((part) => part.text).join("\n") : "";
}
function agentId(message, receipt) {
  const id = message.details?.agentId ?? message.details?.id;
  if (typeof id === "string" && id) return id;
  return receipt.id ?? /^Agent (?:started|resumed) in background\.\r?\nAgent ID:\s*(\S+)/.exec(text(message.content))?.[1];
}
function agentCall(part) {
  return part.type === "toolCall" && part.name === "Agent" && typeof part.id === "string";
}
function launch(work, part) {
  if (!agentCall(part)) return;
  const resume2 = part.arguments?.resume;
  work.launches.set(part.id, typeof resume2 === "string" ? resume2 : void 0);
}
function calls(work, message) {
  if (message.role === "toolCall") launch(work, { ...message, type: "toolCall" });
  if (message.role !== "assistant" || !Array.isArray(message.content)) return;
  for (const part of message.content) launch(work, part);
}
function completionTool(message) {
  return message.role === "toolResult" && ["Agent", "get_subagent_result"].includes(message.toolName);
}
function textReceipt(body) {
  const cleaned = /^Agent not found: "([^"\n]+)"\. It may have been cleaned up\.\s*$/.exec(body);
  if (cleaned) return { id: cleaned[1], status: "completed" };
  const report = /^Agent:\s*(\S+)\r?\nType: [^\n]*?\|\s*Status:\s*([^|\r\n]+)/.exec(body);
  if (report) return { id: report[1], status: report[2] };
  if (/^Agent completed in \d+(?:\.\d+)?s\b/.test(body)) return { status: "completed" };
  return {};
}
function resultRecord(message) {
  const receipt = textReceipt(text(message.content));
  return { id: agentId(message, receipt), status: message.details?.status ?? receipt.status };
}
function result(work, message) {
  if (!completionTool(message)) return;
  const record2 = resultRecord(message);
  const ended = completion(work, record2);
  if (message.toolName !== "Agent") return;
  if (message.isError || ended) work.launches.delete(message.toolCallId);
  else if (work.launches.has(message.toolCallId)) work.launches.set(message.toolCallId, record2.id ?? work.launches.get(message.toolCallId));
}
function terminal(status2) {
  return typeof status2 === "string" && /^(done|completed|success|steered|failed|error|aborted|stopped|killed|cancell?ed|ended|wrapped up)\b/i.test(status2.trim());
}
function completion(work, record2) {
  if (!record2 || !terminal(record2.status)) return false;
  const id = record2.agentId ?? record2.id;
  if (typeof id === "string" && id) settle(work, id);
  return true;
}
function settle(work, id) {
  for (const [call, agent] of work.launches) if (agent === id) work.launches.delete(call);
}
var decode = (value) => value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
function notificationRecord(block) {
  const id = /<(?:task-id|agent-id)>([^<]+)<\/(?:task-id|agent-id)>/.exec(block)?.[1];
  return { id: id && decode(id), status: /<status>([^<]+)<\/status>/.exec(block)?.[1] };
}
function foldSubagentWork(work, message) {
  calls(work, message);
  result(work, message);
  if (message.customType !== "subagent-notification") return;
  completion(work, message.details);
  for (const block of text(message.content).matchAll(/<task-notification>([\s\S]*?)<\/task-notification>/g)) completion(work, notificationRecord(block[1]));
}

// src/lanes/reap/session-work.ts
var JOB_TOOLS = /* @__PURE__ */ new Set(["job_start", "job_watch", "job_list", "job_output", "job_kill"]);
function record(jobs, job) {
  if (typeof job?.id === "string") jobs.set(job.id, { ...jobs.get(job.id), ...job });
}
function foldJobs(jobs, message) {
  if (message.role !== "toolResult" || !JOB_TOOLS.has(message.toolName)) return;
  record(jobs, message.details);
  for (const job of message.details?.jobs ?? []) record(jobs, job);
}
function completions(jobs, message) {
  if (message.customType !== "pi-jobs") return;
  for (const completion2 of message.details?.completions ?? []) record(jobs, completion2?.job);
}
function watch(command, s) {
  if (typeof command !== "string") return;
  const words = command.replace(/["']/g, "").split(/\s+/);
  const start2 = words.findIndex((word) => /(?:^|\/)inbox-watch$/.test(word));
  if (start2 < 0) return;
  const args = words.slice(start2 + 1);
  const aliases = [];
  while (args[0] === "--alias" && args.length > 1) {
    aliases.push(args[1]);
    args.splice(0, 2);
  }
  if (args[0] !== s.id) return;
  s.inboxWatch = true;
  const envAliases = words.slice(0, start2).find((word) => word.startsWith("INBOX_ALIASES="));
  aliases.push(...envAliases?.slice("INBOX_ALIASES=".length).split(",") ?? []);
  s.inboxAliases = [.../* @__PURE__ */ new Set([...s.inboxAliases ?? [], ...aliases.filter(Boolean)])];
}
function workTool(name) {
  return name === "subagent" || JOB_TOOLS.has(name);
}
function pendingCall(pending, part, s) {
  if (part.type !== "toolCall") return;
  if (workTool(part.name)) pending.set(part.id, part.name);
  if (part.name === "job_watch") watch(part.arguments?.command, s);
}
function toolCalls(pending, message, s) {
  if (message.role !== "assistant" || !Array.isArray(message.content)) return;
  for (const part of message.content) pendingCall(pending, part, s);
}
function toolResult(pending, message, s) {
  if (message.role !== "toolResult") return;
  pending.delete(message.toolCallId);
  if (message.toolName === "job_watch") watch(message.details?.command, s);
}
function currentJob(job, s, ctx) {
  const deadline = job.startedAt + job.timeoutSeconds * 1e3;
  return job.cwd === s.cwd && Number.isFinite(deadline) && deadline > ctx.now().getTime();
}
function runningJob(job, s, ctx) {
  if (job.status !== "running") return;
  const kind = commandKind(String(job.command || ""));
  if (kind !== "work" && kind !== "other") {
    (s.helpers ??= []).push(kind);
    return;
  }
  if (!job.command || !Number.isFinite(job.startedAt)) {
    s.asks.push(`job ${job.id} start evidence missing`);
    return;
  }
  if (!currentJob(job, s, ctx)) {
    s.asks.push("job/watch last recorded running; current state unknown");
  } else s.keeps.push("job/watch running (session snapshot)");
}
async function sessionWork(s, ctx) {
  const jobs = /* @__PURE__ */ new Map();
  const pending = /* @__PURE__ */ new Map();
  const agents = { launches: /* @__PURE__ */ new Map() };
  try {
    await scanSession(s.sessionFile, (line) => {
      const entry2 = JSON.parse(line);
      const message = entry2.type === "message" ? entry2.message : entry2;
      foldJobs(jobs, message);
      completions(jobs, message);
      toolCalls(pending, message, s);
      toolResult(pending, message, s);
      foldSubagentWork(agents, message);
    });
  } catch (error) {
    s.asks.push(error.message === "session scan incomplete" ? "session scan incomplete" : "session work history malformed");
    return;
  }
  if (agents.launches.size) s.asks.push("subagent launched without completion");
  for (const tool of pending.values()) {
    if (tool === "job_watch") (s.helpers ??= []).push("watch");
    else s.keeps.push(`${tool} tool call pending`);
  }
  for (const job of jobs.values()) runningJob(job, s, ctx);
}

// src/lanes/reap/session.ts
function sameProcess(value, s, ctx) {
  if (value.pid !== s.pid) return false;
  return !value.cwd || absolute(ctx, value.cwd) === s.cwd;
}
function leaseFor(s, ctx) {
  const leases2 = jsonFiles(join8(ctx.piAgentDir, "issue-work/sessions")).filter((l) => l.cwd && sameProcess(l, s, ctx));
  if (!leases2.length) return void 0;
  const good = leases2.filter((l) => l.procStart === s.procStart);
  if (good.length !== 1) throw new Error("lease/process start mismatch");
  return good[0];
}
function heartbeatFor(s, ctx) {
  const beats = jsonFiles(join8(ctx.home, ".pi/orch/heartbeats")).filter((h) => sameProcess(h, s, ctx));
  if (beats.length > 1) throw new Error("signals disagree: session identity");
  return beats[0];
}
function checkHeartbeat(beat, s, ctx) {
  if (!beat) return;
  const stamp = Date.parse(beat.at ?? beat.updatedAt);
  if (!Number.isFinite(stamp) || ctx.now().getTime() - stamp > 6e5) throw new Error("signals disagree: heartbeat stale");
  if (beat.state !== "working") return;
  if (ctx.now().getTime() - s.lastWrite >= 6e5) throw new Error("signals disagree: heartbeat working versus session write");
  s.keeps.push("heartbeat working");
}
function fileFor(identity2, dir) {
  if (identity2?.sessionFile) return identity2.sessionFile;
  if (!identity2?.sessionId) return void 0;
  const names = readdirSync3(dir).filter((n) => n.endsWith(".jsonl") && n.includes(identity2.sessionId));
  return names.length === 1 ? join8(dir, names[0]) : void 0;
}
function checkFile(s, dir, ctx) {
  if (!s.sessionId || !s.sessionFile) throw new Error("session file unknown");
  if (!isAbsolute3(s.sessionFile)) throw new Error("session file unknown");
  if (!absolute(ctx, s.sessionFile).startsWith(absolute(ctx, dir) + "/")) throw new Error("session file unknown");
  s.lastWrite = mtime(s.sessionFile);
}
async function resolveSession(s, ctx) {
  const dir = sessionDirFor(s.cwd, ctx.piAgentDir);
  const { identity: identity2, beat } = sessionIdentity(s, ctx, dir);
  s.sessionId = identity2?.sessionId;
  s.sessionFile = fileFor(identity2, dir);
  checkFile(s, dir, ctx);
  checkHeartbeat(beat, s, ctx);
  await sessionWork(s, ctx);
}
function sessionIdentity(s, ctx, dir) {
  try {
    readdirSync3(dir);
  } catch {
    throw new Error("sessions directory unreadable or missing");
  }
  const lease = leaseFor(s, ctx);
  const beat = heartbeatFor(s, ctx);
  checkIdentity(lease, beat);
  return { identity: lease || beat, beat };
}
function resolveAdoptSession(s, ctx) {
  const dir = sessionDirFor(s.cwd, ctx.piAgentDir);
  const { identity: identity2 } = sessionIdentity(s, ctx, dir);
  if (identity2) {
    s.sessionId = identity2.sessionId;
    s.sessionFile = fileFor(identity2, dir);
  } else {
    s.sessionFile = newestSession(dir);
    s.sessionId = sessionHeader(s.sessionFile, s.cwd, ctx);
  }
  checkFile(s, dir, ctx);
}
function sessionHeader(file, cwd, ctx) {
  const header = JSON.parse(readFileSync5(file, "utf8").split("\n")[0]);
  if (!validHeader(header)) throw new Error("session identity unknown");
  if (header.cwd && absolute(ctx, header.cwd) !== cwd) throw new Error("signals disagree: session cwd");
  return header.id;
}
function validHeader(header) {
  return header.type === "session" && typeof header.id === "string" && !!header.id;
}
function newestSession(dir) {
  const files = readdirSync3(dir).filter((n) => n.endsWith(".jsonl")).map((n) => join8(dir, n));
  files.sort((a, b) => mtime(b) - mtime(a) || a.localeCompare(b));
  const first = files.findIndex((file) => !isChildSession(file));
  if (first < 0) throw new Error("session file unknown");
  const latest = mtime(files[first]);
  for (let i = first + 1; i < files.length && mtime(files[i]) === latest; i++) {
    if (!isChildSession(files[i])) throw new Error("conflict: equally new sessions");
  }
  return files[first];
}
function checkIdentity(lease, beat) {
  if (!lease || !beat?.sessionId) return;
  if (beat.sessionId !== lease.sessionId) throw new Error("signals disagree: session identity");
}

// src/lanes/reap/inbox.ts
import { existsSync as existsSync3, readFileSync as readFileSync6, readdirSync as readdirSync4, statSync as statSync6 } from "node:fs";
import { join as join9 } from "node:path";

// src/lanes/status-line.ts
function parseStatus(line = "") {
  const match = /^(waiting-on|barred-by|parked) "(.*)" until (\S+)$/.exec(line);
  if (match) return { kind: match[1], until: Date.parse(match[3]) };
  if (/^closed\b/.test(line)) return { kind: "closed" };
  return { kind: /^working\b/.test(line) ? "working" : "other" };
}
function suppressed(line, now) {
  const status2 = parseStatus(line);
  return status2.kind === "parked" || (status2.kind === "waiting-on" || status2.kind === "barred-by") && (status2.until ?? 0) > now.getTime();
}
var clean = (text2) => text2.replace(/"/g, "'").replace(/\s+/g, " ").trim();
function closedLine(to, reason, now) {
  return `closed${to ? ` reassigned-to ${to}` : ""} at ${now.toISOString()}${reason ? ` reason "${clean(reason)}"` : ""}`;
}

// src/lanes/reap/inbox.ts
function validMarker(time, now) {
  return Number.isFinite(time) && time > 0 && time <= now;
}
function markerTime(s, root, dir, now) {
  const times = [];
  const canonical2 = join9(dir, `${s.id}-inbox.marker`);
  if (existsSync3(canonical2)) times.push(statSync6(canonical2).mtimeMs);
  const watcher = join9(root, ".state", `inbox-${s.id}.marker`);
  if (existsSync3(watcher)) {
    const value = readFileSync6(watcher, "utf8").trim();
    times.push(/^\d+$/.test(value) ? Number(value) * 1e3 : NaN);
  }
  if (!times.length) {
    (s.notes ??= []).push("inbox marker missing");
    return void 0;
  }
  if (times.some((time) => !validMarker(time, now))) {
    s.asks.push("inbox marker invalid");
    return void 0;
  }
  return Math.min(...times);
}
function addressed(name, ids, message) {
  if (!message) return ids.some((id) => messageTokenMatch(name, id));
  return ids.some((id) => message.to.some((to) => messageTokenMatch(`${to}.md`, id)));
}
function pendingWithoutWatch(s, marker) {
  return s.unread.length > 0 && marker === void 0 && !s.inboxWatch;
}
function checkMessage(name, s, options) {
  if (!name.endsWith(".md")) return;
  const message = parseMessageName(name);
  if (message?.from === s.id) return;
  if (!addressed(name, options.ids, message)) return;
  if (options.since === void 0 || statSync6(join9(options.dir, name)).mtimeMs <= options.since) return;
  if (!message) s.asks.push("message name ambiguous (token match)");
  s.unread.push(name);
}
function inboxAndStatus(s, env) {
  const { c, root, ctx, lane } = env;
  const dir = expand(c.messages.dir, c, root, ctx.home);
  const marker = markerTime(s, root, dir, ctx.now().getTime());
  const since = marker ?? s.lastWrite;
  const ids = [
    s.id,
    ...s.inboxAliases ?? [],
    ...ctx.env.INBOX_ALIASES?.split(",") ?? [],
    c.messages.broadcast,
    "ALL",
    lane.group
  ].filter((id) => Boolean(id));
  for (const name of existsSync3(dir) ? readdirSync4(dir) : []) checkMessage(name, s, { dir, ids, since });
  s.keeps.push(...s.unread.map(() => "unread inbox"));
  if (pendingWithoutWatch(s, marker)) s.asks.push("pending inbound; inbox marker and watch evidence missing");
  s.status = optionalText(join9(dir, "status", `${s.id}.status`));
  if (suppressed(s.status?.trim(), ctx.now())) s.keeps.push("declared wait until future");
}

// src/lanes/reap/ownership.ts
import { join as join12 } from "node:path";

// src/lanes/reap/subagents.ts
import { join as join10 } from "node:path";
function owned(status2, s) {
  if (status2.role !== "subagent") return false;
  if (status2.primarySessionId !== void 0) return status2.primarySessionId === s.sessionId;
  return s.pid !== void 0 && status2.pid === s.pid;
}
function fresh(status2, now) {
  if (terminal(status2.state)) return false;
  const age2 = typeof status2.at === "string" ? now - Date.parse(status2.at) : NaN;
  return Number.isFinite(age2) && age2 >= 0 && age2 <= 6e5;
}
function subagents(s, ctx) {
  const statuses = jsonFiles(join10(ctx.piAgentDir, "context-budget/status"));
  if (statuses.some((status2) => owned(status2, s) && fresh(status2, ctx.now().getTime()))) s.keeps.push("subagent running");
}

// src/lanes/reap/local-claims.ts
import { readdirSync as readdirSync5 } from "node:fs";
import { join as join11, relative as relative3 } from "node:path";
function statusFiles(base) {
  const dirs = [base];
  const files = [];
  let scanned = 0;
  while (dirs.length) {
    const dir = dirs.pop();
    let entries;
    try {
      entries = readdirSync5(dir, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    scanned += entries.length;
    if (scanned > 1e4) throw new Error(`local claim scan exceeds limit: ${base}`);
    for (const entry2 of entries) {
      if (entry2.isDirectory()) dirs.push(join11(dir, entry2.name));
      else if (entry2.isFile() && entry2.name === "status.md") files.push(join11(dir, entry2.name));
    }
  }
  return files;
}
function field(text2, name) {
  return new RegExp(`^\\*\\*${name}:\\*\\*\\s*(.+)$`, "mi").exec(text2)?.[1].trim().replace(/^`|`$/g, "");
}
function exactOwner(text2, s, lane) {
  if (field(text2, "Session") === s.sessionId || field(text2, "SessionId") === s.sessionId) return true;
  if ([field(text2, "Cwd"), field(text2, "Worktree")].includes(s.cwd)) return true;
  const repo = field(text2, "Repo");
  if (repo && repo.toLowerCase() !== lane.repo?.toLowerCase()) return false;
  return Boolean(lane.branch && field(text2, "Branch") === lane.branch);
}
function issueOwner(text2, path, lane, base) {
  if (!lane.repo || !lane.issue) return false;
  const issue = field(text2, "Issue");
  const ref = `${lane.repo}#${lane.issue}`.toLowerCase();
  if (issue?.toLowerCase() === ref) return true;
  if (field(text2, "Repo")?.toLowerCase() === lane.repo.toLowerCase() && issue === `#${lane.issue}`) return true;
  return relative3(base, path).toLowerCase() === `${lane.repo}/${lane.issue}/status.md`.toLowerCase();
}
function localClaims(s, env) {
  const bases = [.../* @__PURE__ */ new Set([env.root, s.cwd])].map((root) => join11(root, ".ai-work/issue-work"));
  for (const base of bases) for (const path of statusFiles(base)) {
    const text2 = optionalText(path);
    if (field(text2, "State")?.toLowerCase() !== "in-progress") continue;
    if (exactOwner(text2, s, env.lane) || issueOwner(text2, path, env.lane, base)) s.keeps.push("in-progress local claim");
    else if (!field(text2, "Repo") || field(text2, "Repo")?.toLowerCase() === env.lane.repo?.toLowerCase()) {
      s.asks.push("local claim ownership unknown");
    }
  }
}

// src/lanes/reap/ownership.ts
function registry(text2) {
  const folded = /* @__PURE__ */ new Map();
  for (const line of text2.split("\n").filter((l) => l.trim())) {
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      throw new Error("cannot read issue-work registry");
    }
    if (!validEvent(ev)) throw new Error("cannot read issue-work registry");
    const key = `${ev.repo.toLowerCase()}#${ev.issue}`;
    folded.set(key, { ...folded.get(key), ...ev });
  }
  return [...folded.values()];
}
function validEvent(ev) {
  return Boolean(ev?.repo && Number.isInteger(ev.issue) && ev.sessionId && ev.source);
}
function classifyClaim(claim, s) {
  s.claims.push(claim);
  if (activeUnnoted(claim)) {
    s.keeps.push("in-progress claim");
    return;
  }
  if (readyClaim(claim)) return;
  s.asks.push("claim needs named ready/blocked note or completion evidence");
}
function namedNotes(s, env) {
  const pattern = new RegExp(`(^|[^A-Z0-9-])${s.id}([^A-Z0-9-]|$)`);
  for (const name of ["NOW.md", "WATCHES.md"]) if (pattern.test(optionalText(join12(env.root, "coordinator", name)) || "")) s.asks.push(`named in ${name}`);
}
function assigned(task, s) {
  return [s.sessionId, s.id].includes(task.assignee) || task.assignee?.sessionId === s.sessionId;
}
function openTask(task) {
  return ["claimed", "blocked", "ready"].includes(task.state || task.status);
}
function orchestration(s, env) {
  const { ctx } = env;
  for (const task of jsonFiles(join12(ctx.home, ".pi/orch/tasks"))) if (assigned(task, s) && openTask(task)) s.asks.push("assigned pi-orch task requires handoff");
}
function claimMapsToLane(claim, s, lane) {
  if (lane.repo && claim.repo.toLowerCase() !== lane.repo.toLowerCase()) return false;
  return claim.sessionId === s.sessionId || claim.cwd === s.cwd || claim.worktree === s.cwd || Boolean(claim.branch && claim.branch === lane.branch);
}
async function claimsAndOwnership(s, env) {
  const text2 = optionalText(join12(env.ctx.piAgentDir, "issue-work/registry.jsonl"));
  const claims = registry(text2 || "").filter((claim) => claimMapsToLane(claim, s, env.lane));
  for (const claim of claims) classifyClaim(claim, s);
  localClaims(s, env);
  namedNotes(s, env);
  orchestration(s, env);
  await subagents(s, env.ctx);
}
function readyClaim(claim) {
  if (["done", "in-review"].includes(claim.state || "")) return true;
  return ["blocked", "planned", "paused", "in-progress"].includes(claim.state || "") && Boolean(claim.note?.trim());
}
function activeUnnoted(claim) {
  return claim.state === "in-progress" && !claim.note?.trim();
}

// src/lanes/reap/signals.ts
function snooze(s, env) {
  const text2 = optionalText(join13(env.root, ".state/snooze", s.id));
  if (text2 === void 0) return;
  const until2 = Date.parse(text2.trim());
  if (!Number.isFinite(until2)) throw new Error("cannot read snooze");
  if (until2 > env.ctx.now().getTime()) s.keeps.push("snoozed");
}
function idle(s, env) {
  if (env.ctx.now().getTime() - s.lastWrite < env.minutes * 6e4) {
    s.keeps.push(`recent write (< ${env.minutes} minutes)`);
  }
}
async function collect(env) {
  const { c, lane, root, ctx } = env;
  const s = {
    id: lane.id,
    cwd: "",
    asks: [],
    keeps: [],
    finished: false,
    takeover: false,
    pids: [],
    claims: [],
    git: {},
    unread: []
  };
  if (lane.closed) {
    s.keeps.push("closed");
    return s;
  }
  const protectedReason = callerProtection(env);
  if (protectedReason) {
    s.keeps.push(protectedReason);
    return s;
  }
  try {
    s.cwd = worktreePath(env);
    s.pids = await processIds(ctx, s.cwd);
    if (!s.pids.length) {
      s.keeps.push("not running");
      return s;
    }
    if (s.pids.length !== 1) {
      s.asks.push("shared cwd");
      return s;
    }
    s.pid = s.pids[0];
    await processEvidence(s, ctx);
    await resolveSession(s, ctx);
    idle(s, env);
    snooze(s, env);
    inboxAndStatus(s, env);
    await claimsAndOwnership(s, env);
    s.git = await gitEvidence(ctx, lane, s.cwd);
    if (s.git.error) s.asks.push(s.git.error);
  } catch (e) {
    s.asks.push(e.message);
  }
  return s;
}
function worktreePath({ lane, c, root, ctx }) {
  const path = laneDir(lane, c, root, ctx);
  try {
    return absolute(ctx, path);
  } catch (error) {
    if (error.code === "ENOENT") throw new Error(`worktree gone: ${path}`);
    throw error;
  }
}
function callerProtection({ ctx, lane, c }) {
  const id = ctx.env.PI_ORCH_ID;
  if (lane.id === id) return "caller";
  const caller = c.lanes.find((l) => l.id === id);
  if (caller && effectiveParent(caller, c) === lane.id) return "caller's parent";
  return void 0;
}

// src/lanes/reap/handoff.ts
import { createHash as createHash2 } from "node:crypto";
import { mkdirSync as mkdirSync4, writeFileSync as writeFileSync4 } from "node:fs";
import { join as join15 } from "node:path";

// src/lanes/backend.ts
import { mkdirSync as mkdirSync3, readdirSync as readdirSync6, readFileSync as readFileSync7, renameSync as renameSync3, statSync as statSync7, writeFileSync as writeFileSync3 } from "node:fs";
import { randomUUID as randomUUID3 } from "node:crypto";
import { join as join14 } from "node:path";
function addressed2(m, id) {
  return m.to.some((to) => to === id || `-${to}-`.includes(`-${id}-`));
}
var FileBackend = class {
  name = "file";
  dir;
  now;
  broadcast;
  constructor(dir, now, broadcast = "ALL") {
    this.dir = dir;
    this.now = now;
    this.broadcast = broadcast;
  }
  async send(m) {
    if (!validId(m.from) || !validRecipientId(m.to) || !validTopic(m.topic)) throw new Error("invalid message name");
    mkdirSync3(this.dir, { recursive: true });
    const at = this.now();
    for (let i = 1; ; i++) {
      const name = messageName(m.from, m.to, m.topic, at, i);
      const path = join14(this.dir, name);
      try {
        writeFileSync3(path, m.body, { flag: "wx" });
        return { name, from: m.from, to: [m.to], topic: m.topic, at, path };
      } catch (e) {
        if (e.code !== "EEXIST") throw e;
      }
    }
  }
  async postPassive(m) {
    if (!validTopic(m.topic)) throw new Error("invalid message name");
    mkdirSync3(this.dir, { recursive: true });
    const at = this.now();
    for (let i = 1; ; i++) {
      const name = messageName("", "BCAST", m.topic, at, i).replace(/^-to-/, "");
      const path = join14(this.dir, name);
      try {
        writeFileSync3(path, m.body, { flag: "wx" });
        return { name, from: "", to: ["BCAST"], topic: m.topic, at, path };
      } catch (e) {
        if (e.code !== "EEXIST") throw e;
      }
    }
  }
  async list(filter = {}) {
    let names;
    try {
      names = readdirSync6(this.dir);
    } catch (e) {
      if (e.code === "ENOENT") return [];
      throw e;
    }
    const messages2 = [];
    for (const name of names) {
      const parsed = parseMessageName(name);
      if (!parsed) continue;
      const stat2 = statSync7(join14(this.dir, name));
      if (!stat2.isFile()) continue;
      const ref = { name, ...parsed, at: stat2.mtime };
      if (filter.from !== void 0 && ref.from !== filter.from) continue;
      if (filter.to !== void 0 && !addressed2(ref, filter.to)) continue;
      messages2.push(ref);
    }
    return messages2.sort((a, b) => b.at.getTime() - a.at.getTime() || b.name.localeCompare(a.name)).slice(0, filter.limit);
  }
  async inbox(lane, opts = {}) {
    const recipients = [lane, "ALL", this.broadcast, ...opts.groups || [], ...opts.aliases || []];
    return (await this.list()).filter((m) => ![lane, ...opts.aliases || []].includes(m.from) && recipients.some((id) => addressed2(m, id)));
  }
  async setStatus(lane, line) {
    if (!validId(lane)) throw new Error("invalid lane id");
    const dir = join14(this.dir, "status");
    mkdirSync3(dir, { recursive: true });
    const tmp = join14(dir, `.${lane}-${randomUUID3()}.tmp`);
    writeFileSync3(tmp, `${line}
`, { flag: "wx" });
    renameSync3(tmp, join14(dir, `${lane}.status`));
  }
  async unread(lane, opts = {}) {
    if (!validId(lane)) throw new Error("invalid lane id");
    let since;
    try {
      since = statSync7(join14(this.dir, `${lane}-inbox.marker`)).mtimeMs;
    } catch (e) {
      if (e.code === "ENOENT") return void 0;
      throw e;
    }
    return (await this.inbox(lane, opts)).filter((m) => m.at.getTime() > since);
  }
  async status(lane) {
    if (!validId(lane)) throw new Error("invalid lane id");
    try {
      return readFileSync7(join14(this.dir, "status", `${lane}.status`), "utf8").split(/\r?\n/)[0];
    } catch (e) {
      if (e.code === "ENOENT") return void 0;
      throw e;
    }
  }
};
function backendFor(config, ctx, root) {
  return new FileBackend(expand(config.messages.dir, config, root, ctx.home), ctx.now, config.messages.broadcast);
}

// src/lanes/reap/handoff.ts
function fingerprint(s) {
  return createHash2("sha256").update(JSON.stringify(s)).digest("hex");
}
function packPath(env) {
  return join15(env.root, ".state/handoffs", env.lane.id);
}
function readPack(env) {
  const text2 = optionalText(join15(packPath(env), "handoff.json"));
  if (text2 === void 0) return void 0;
  const value = JSON.parse(text2);
  if (!validPack(value, env.lane.id)) throw new Error("invalid handoff pack");
  return value;
}
async function recipient(env, to) {
  const { c, lane, root, ctx } = env;
  const target = c.lanes.find((l) => l.id === to && !l.retired);
  validateRecipient({ to, target }, env);
  const cwd = recipientCwd(env, target);
  if ((await processIds(ctx, absolute(ctx, cwd))).length !== 1) {
    throw new UsageError("handoff recipient is not live or has shared cwd");
  }
}
async function prepare(env, to, s) {
  const { c, lane, root, ctx } = env;
  await recipient(env, to);
  if (s.asks.length || s.keeps.length) throw new Error(`handoff blocked: ${[...s.asks, ...s.keeps].join("; ")}`);
  const hash = fingerprint(s);
  const old = readPack(env);
  if (reusable(old, hash, to)) return old;
  const dir = packPath(env);
  mkdirSync4(dir, { recursive: true });
  const pack = {
    version: 1,
    id: `${lane.id}-${hash.slice(0, 12)}`,
    from: lane.id,
    to,
    at: ctx.now().toISOString(),
    fingerprint: hash,
    signals: s
  };
  const notes = ["NOW.md", "WATCHES.md", "STATE.md"].map((n) => `## ${n}
${optionalText(join15(root, "coordinator", n)) || "unknown/not present"}`).join("\n\n");
  writeFileSync4(join15(dir, "HANDOFF.md"), [
    `# Handoff ${pack.id}`,
    `Recipient: ${to}`,
    `Branch: ${lane.branch ?? "unknown"}`,
    `SHA: ${s.git.head || "unknown"}`,
    `Dirty: ${s.git.dirty}`,
    `Ahead: ${s.git.ahead ?? "unknown"}`,
    `Uncommitted paths: ${JSON.stringify(s.git.paths)}`,
    `Unpushed commits: ${JSON.stringify(s.git.unpushed)}`,
    `Tree digest: ${s.git.digest}`,
    `PR merged at HEAD: ${s.git.merged ?? "unknown"}`,
    ``,
    `## Claims`,
    `${JSON.stringify(s.claims, null, 2)}`,
    ``,
    `## Deliveries / pending acknowledgements / candidate ownership`,
    `Unknown: file messages are not machine-readable acknowledgements. Recipient must take these over explicitly.`,
    ``,
    `## Next action`,
    `Review claims, branch, preserved worktree and pending acknowledgements. Accept using lanes handoff ${lane.id} --accept --from ${to}. Never mark claims done just to retire.`,
    ``,
    `${notes}`,
    ``
  ].join("\n"));
  atomicJson(join15(dir, "handoff.json"), pack);
  const message = await backendFor(c, ctx, root).send({
    from: c.coordinator.id,
    to,
    topic: "handoff-request",
    body: `Review ${join15(dir, "HANDOFF.md")} and ${join15(dir, "handoff.json")}. Explicitly accept with: lanes handoff ${lane.id} --accept --from ${to}. This transfers next-action and pending acknowledgement ownership; it does not complete claims.`
  });
  pack.requestMessage = message.name;
  atomicJson(join15(dir, "handoff.json"), pack);
  return pack;
}
async function accept(env, from) {
  const { lane, ctx } = env;
  validateAcceptanceIdentity(env, from);
  const pack = readPack(env);
  if (!pack || pack.to !== from) throw new UsageError("acceptance must come from the named handoff recipient");
  await recipient(env, from);
  const current = await collect(env);
  if (fingerprint(current) !== pack.fingerprint) {
    throw new Error("handoff evidence changed; prepare a new pack before accepting");
  }
  pack.acceptance = { from, at: ctx.now().toISOString(), fingerprint: pack.fingerprint };
  atomicJson(join15(packPath(env), "handoff.json"), pack);
  return pack;
}
function handoffRecipient(lane, c, override) {
  return override || effectiveParent(lane, c);
}
function recipientCwd(env, target) {
  const { c, root, ctx } = env;
  return target ? laneDir(target, c, root, ctx) : expand(c.coordinator.cwd, c, root, ctx.home);
}
function validPack(value, id) {
  return value.version === 1 && value.from === id && typeof value.fingerprint === "string";
}
function reusable(pack, hash, to) {
  if (!pack?.requestMessage) return false;
  return pack.fingerprint === hash && pack.to === to;
}
function validateRecipient(input, env) {
  const error = "handoff recipient must be another active lane or coordinator";
  if (input.to === env.lane.id) throw new UsageError(error);
  if (!input.target && input.to !== env.c.coordinator.id) throw new UsageError(error);
}
function validateAcceptanceIdentity(env, from) {
  const caller = env.ctx.env.PI_ORCH_ID;
  if (caller && caller !== from) throw new UsageError("--from must match PI_ORCH_ID");
}

// src/lanes/commands/handoff.ts
async function handoff(args, opts, env) {
  const { c, root, ctx } = env;
  const lane = activeLane(args, c);
  const minutes = c.idle?.minutes ?? 75;
  if (opts.accept) {
    validateAcceptance(opts);
    await accept({ c, lane, root, ctx, minutes }, opts.from);
    ctx.out(`accepted handoff ${lane.id} by ${opts.from}`);
    return 0;
  }
  if (opts.from) throw new UsageError("--from requires --accept");
  const s = await collect({ c, lane, root, ctx, minutes });
  const pack = await prepare({ c, lane, root, ctx, minutes }, handoffRecipient(lane, c, opts.to), s);
  atomicJson(join16(root, ".state/reap-plan.json"), { at: ctx.now().toISOString(), rows: [{
    id: lane.id,
    verdict: "handoff",
    pack: relative4(root, packPath({ root, lane })),
    signals: s
  }] });
  ctx.out(`handoff ${pack.id}: ${packPath({ root, lane })}`);
  return 0;
}
function activeLane(args, c) {
  const lane = c.lanes.find((l) => l.id === args[0] && !l.retired);
  if (args.length !== 1 || !lane) throw new UsageError("handoff requires an active lane ID");
  return lane;
}
function validateAcceptance(opts) {
  if (!opts.from || opts.to) throw new UsageError("handoff --accept requires --from ID and no --to");
}

// src/lanes/commands/reap.ts
import { join as join22, relative as relative6 } from "node:path";

// src/lanes/reap/summary.ts
import { existsSync as existsSync4, readdirSync as readdirSync7 } from "node:fs";
import { join as join17 } from "node:path";
function summaryLine({ label, names }) {
  const suffix = names.length > 10 ? ` (+${names.length - 10} more)` : "";
  return `${label} (${names.length}): ${names.slice(0, 10).join(", ")}${suffix}`;
}
function mapped(claim, signals, env) {
  return signals.some((signal) => {
    const lane = env.c.lanes.find((lane2) => lane2.id === signal.id);
    return lane !== void 0 && claimMapsToLane(claim, signal, lane);
  });
}
function summary(signals, env) {
  const result2 = [];
  const dir = expand(env.c.messages.dir, env.c, env.root, env.ctx.home);
  const names = existsSync4(dir) ? readdirSync7(dir).filter((name) => name.endsWith(".md") && !parseMessageName(name)) : [];
  if (names.length) result2.push({ label: "Unparseable messages", names });
  const text2 = optionalText(join17(env.ctx.piAgentDir, "issue-work/registry.jsonl"));
  try {
    const foreign2 = registry(text2 ?? "").filter((claim) => !mapped(claim, signals, env));
    if (foreign2.length) result2.push({ label: "Foreign claims", names: foreign2.map((claim) => `${claim.repo}#${claim.issue}`) });
  } catch {
    result2.push({ label: "Claim summary unavailable", names: ["cannot read issue-work registry"] });
  }
  return result2;
}

// src/lanes/reap/own-context.ts
import { join as join19 } from "node:path";
import { createHash as createHash4 } from "node:crypto";

// src/lanes/terminal.ts
import { join as join18 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
var shellQuote = (s) => `'${s.replace(/'/g, "'\\''")}'`;
var appleScriptString = (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r");
function detectBackend(configured, ctx) {
  if (!BACKENDS.includes(configured)) throw new UsageError("invalid terminal.backend");
  if (configured !== "auto") return configured;
  if (ctx.env.TMUX) return "tmux";
  if (ctx.platform === "darwin" && ctx.env.TERM_PROGRAM === "iTerm.app") return "iterm";
  if (ctx.platform === "darwin" && ctx.env.TERM_PROGRAM === "Apple_Terminal") return "terminal-app";
  return "print";
}
function launchCommand(c, root, cwd, id, _prompt, _wrapper, messages2, launcher = [process.execPath, fileURLToPath2(new URL("./cli.ts", import.meta.url))], opts = {}) {
  const unset = c.launch.unsetEnv.map((name) => `-u ${name}`).join(" ");
  const args = [...launcher, "--dir", root, "run", id];
  if (opts["from-handoff"]) args.push("--from-handoff", opts["from-handoff"]);
  if (opts["handoff-digest"]) args.push("--handoff-digest", opts["handoff-digest"]);
  return `cd ${shellQuote(cwd)} && env ${unset ? `${unset} ` : ""}PI_ORCH_ID=${id} LANES_DIR=${shellQuote(root)} INBOX_DIR=${shellQuote(messages2)} LANE_STATUS_DIR=${shellQuote(join18(messages2, "status"))} ${args.map(shellQuote).join(" ")}`;
}
function appleScriptTabCommand(command) {
  const delay = 30;
  return appleScriptString(`${command} || { printf '\\nLane launch failed (exit %s); this shell will exit in %s seconds.\\n' "$?" ${delay} >&2; sleep ${delay}; exit 0; }`);
}
function terminalBackend(name) {
  if (!BACKENDS.includes(name) || name === "auto") throw new UsageError("invalid terminal.backend");
  return { quit: (ctx, tty, guard) => nudgeTerminal(name, ctx, { tty, text: "/quit" }, guard), nudge: (ctx, input, guard) => nudgeTerminal(name, ctx, input, guard), async start(ctx, { id, cwd, command }) {
    if (name === "print") {
      ctx.out(command);
      return 0;
    }
    let cmd;
    let args;
    if (name === "terminal-app") {
      cmd = "osascript";
      args = ["-e", `tell application "Terminal"
set launchedTab to do script "${appleScriptTabCommand(command)}"
if launchedTab is missing value then error "Terminal did not return a launched tab"
activate
end tell
return "launched"`];
    } else if (name === "iterm") {
      cmd = "osascript";
      args = ["-e", `tell application "iTerm2"
create window with default profile
tell current session of current window to write text "${appleScriptTabCommand(command)}"
activate
end tell`];
    } else {
      cmd = "tmux";
      if (ctx.env.TMUX) args = ["new-window", "-n", id, "-c", cwd];
      else {
        const exists = (await ctx.run("tmux", ["has-session", "-t", "lanes"], { timeoutMs: 1e4 })).code === 0;
        args = exists ? ["new-window", "-t", "lanes", "-n", id, "-c", cwd] : ["new-session", "-d", "-s", "lanes", "-n", id, "-c", cwd];
      }
      args.push(`sh -c ${shellQuote(command)}`);
    }
    const result2 = await ctx.run(cmd, args, { timeoutMs: 3e4 });
    if (result2.code !== 0) {
      ctx.err(`${cmd} failed: ${result2.stderr.trim()}`);
      ctx.out(command);
      return 1;
    }
    if (name === "terminal-app" && result2.stdout.trim() !== "launched") {
      ctx.err("terminal-app did not confirm launch. If no tab opened, run the printed command manually.");
      ctx.out(command);
      return 1;
    }
    if (name === "tmux" && !ctx.env.TMUX) ctx.out("attach with: tmux attach -t lanes");
    return 0;
  } };
}
async function nudgeTerminal(name, ctx, { tty, text: text2 }, beforeSend) {
  if (!/^[A-Za-z0-9/]+$/.test(tty)) throw new UsageError("invalid tty");
  if (name === "print") return "not-found";
  if (name === "tmux") {
    const panes = await ctx.run("tmux", ["list-panes", "-a", "-F", "#{pane_tty} #{pane_id}"], { timeoutMs: 1e4 });
    if (panes.code !== 0) throw new Error("tmux list-panes failed");
    const pane = panes.stdout.split("\n").map((s) => s.trim().split(/\s+/)).find(([t]) => t === `/dev/${tty}`)?.[1];
    if (!pane) return "not-found";
    await guardQuit(beforeSend);
    for (const args of [["send-keys", "-t", pane, "-l", "--", text2], ["send-keys", "-t", pane, "Enter"]]) {
      if ((await ctx.run("tmux", args, { timeoutMs: 1e4 })).code !== 0) throw new Error("tmux send-keys failed");
    }
    return "sent";
  }
  const escaped = appleScriptString(text2);
  const script = name === "terminal-app" ? `tell application "Terminal"
  repeat with w in windows
    set targetTab to missing value
    try
      repeat with t in tabs of w
        if tty of t is "/dev/${tty}" then
          set targetTab to contents of t
          exit repeat
        end if
      end repeat
    end try
    if targetTab is not missing value then
      do script "${escaped}" in targetTab
      return "sent"
    end if
  end repeat
  return "not-found"
end tell` : `tell application "iTerm2"
  repeat with w in windows
    set targetSession to missing value
    try
      repeat with t in tabs of w
        repeat with s in sessions of t
          if tty of s is "/dev/${tty}" then
            set targetSession to contents of s
            exit repeat
          end if
        end repeat
        if targetSession is not missing value then exit repeat
      end repeat
    end try
    if targetSession is not missing value then
      tell targetSession to write text "${escaped}"
      return "sent"
    end if
  end repeat
  return "not-found"
end tell`;
  await guardQuit(beforeSend);
  const result2 = await ctx.run("osascript", ["-e", script], { timeoutMs: 1e4 });
  if (result2.code !== 0) throw new Error(`osascript failed: ${result2.stderr.trim()}`);
  return result2.stdout.trim() === "sent" ? "sent" : "not-found";
}
async function guardQuit(guard) {
  if (guard) await guard();
}

// src/lanes/reap/context-format.ts
import { createHash as createHash3 } from "node:crypto";
import { lstatSync as lstatSync2, readFileSync as readFileSync8 } from "node:fs";
var HEADINGS = [
  "Goal",
  "Repository",
  "Worktree",
  "Branch",
  "HEAD",
  "Dirty files",
  "Issue claims",
  "Open PRs or candidates",
  "External work",
  "Next step",
  "User constraints",
  "Open items",
  "Launch prompt"
];
var HANDOFF_FORMAT = `Use nonempty Markdown sections: ${HEADINGS.map((heading) => `## ${heading}`).join(", ")}.
Use a fenced JSON object (opening fence: \`\`\`json) under ## Snapshot.`;
function sections(text2) {
  const matches = [...text2.matchAll(/^##\s+([^\r\n]+)\r?$/gm)];
  const result2 = /* @__PURE__ */ new Map();
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const end = matches[i + 1]?.index ?? text2.length;
    result2.set(match[1].trim().toLowerCase(), text2.slice(match.index + match[0].length, end).trim());
  }
  return result2;
}
function snapshotSection(section) {
  const json = section?.match(/^```json\s*\n([\s\S]*?)\n```\s*$/)?.[1];
  if (!json) throw new Error(`lane handoff requires a JSON Snapshot section. ${HANDOFF_FORMAT}`);
  const snapshot = JSON.parse(json);
  if (!validSnapshot(snapshot)) throw new Error("lane handoff Snapshot invalid");
  return snapshot;
}
function strings(value) {
  return Array.isArray(value) && value.every((s) => typeof s === "string");
}
function optionalIdentity(value) {
  return value === void 0 || typeof value === "string" && Boolean(value);
}
function validSnapshot(s) {
  if (!s || !/^[a-f0-9]{40,64}$/.test(s.head)) return false;
  if (!strings(s.paths) || !strings(s.unpushed)) return false;
  return typeof s.worktree === "string" && Boolean(s.worktree) && [s.repo, s.branch].every(optionalIdentity);
}
function readContext(path) {
  const stat2 = lstatSync2(path);
  if (!stat2.isFile()) throw new Error("lane handoff must be a regular file");
  const text2 = readFileSync8(path, "utf8");
  const parts = sections(text2);
  for (const heading of HEADINGS) {
    if (!parts.get(heading.toLowerCase())) throw new Error(`lane handoff missing ${heading}. ${HANDOFF_FORMAT}`);
  }
  return {
    text: text2,
    snapshot: snapshotSection(parts.get("snapshot")),
    mtime: stat2.mtimeMs,
    digest: createHash3("sha256").update(text2).digest("hex")
  };
}
function expectedSnapshot(env, s) {
  return {
    head: s.git.head,
    paths: s.git.paths,
    digest: s.git.digest,
    unpushed: s.git.unpushed,
    repo: env.lane.repo,
    worktree: s.cwd,
    branch: env.lane.branch
  };
}
function validateContext(file, expected) {
  const actual = file.snapshot;
  if (actual.head !== expected.head) throw new Error("lane handoff HEAD differs from worktree");
  validateDirty(actual, expected);
  if (!samePaths(actual.unpushed, expected.unpushed)) throw new Error("lane handoff unpushed commits differ");
  validateLocation(actual, expected);
}
function validateDirty(actual, expected) {
  if (!samePaths(actual.paths, expected.paths)) throw new Error("lane handoff has unaccounted dirty files");
  if (actual.digest !== expected.digest) throw new Error("lane handoff dirty digest differs from worktree");
}
function validateLocation(actual, expected) {
  for (const key of ["repo", "worktree", "branch"]) {
    if (actual[key] !== expected[key]) throw new Error(`lane handoff ${key} differs`);
  }
}
function samePaths(actual, expected) {
  return JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort());
}

// src/lanes/reap/own-context.ts
function contextPath(env) {
  return join19(env.root, ".state/handoffs", `${env.lane.id}.md`);
}
function receiptPath(env) {
  return join19(env.root, ".state/handoffs", `${env.lane.id}.request.json`);
}
function version(s) {
  const state = { pid: s.pid, procStart: s.procStart, sessionId: s.sessionId, git: s.git, claims: s.claims };
  return createHash4("sha256").update(JSON.stringify(state)).digest("hex");
}
function cached(env, s) {
  const text2 = optionalText(receiptPath(env));
  if (text2 === void 0) return false;
  const receipt = JSON.parse(text2);
  if (receipt.version !== version(s)) return false;
  const file = readContext(contextPath(env));
  validateContext(file, expectedSnapshot(env, s));
  if (file.digest !== receipt.digest || file.mtime !== receipt.mtime) throw new Error("lane handoff changed after validation");
  return true;
}
async function request(env, s) {
  if (!s.tty) throw new Error("lane handoff TTY unknown");
  const backend = terminalBackend(detectBackend("auto", env.ctx));
  let at = env.ctx.now().getTime();
  const text2 = `Write your own context handoff to ${contextPath(env)}. Use nonempty ## sections: ${HEADINGS.join(", ")}. Preserve user constraints verbatim. Add ## Snapshot with a fenced json object matching ${JSON.stringify(expectedSnapshot(env, s))}. Account for every dirty path, outstanding acknowledgement, candidate and CI run. Do not quit.`;
  const result2 = await backend.nudge(env.ctx, { tty: s.tty, text: text2 }, async () => {
    await unchanged(env, s);
    at = env.ctx.now().getTime();
  });
  if (result2 !== "sent") throw new Error("could not request lane's own handoff through its terminal");
  return at;
}
async function unchanged(env, s) {
  const current = await collect(env);
  if (current.asks.length || current.keeps.length) throw new Error("handoff request safety evidence changed");
  if (version(current) !== version(s)) throw new Error("handoff request safety evidence changed");
}
async function waitForContext(env, s, at) {
  const sleep = env.ctx.sleep || ((ms) => new Promise((resolve12) => setTimeout(resolve12, ms)));
  let reason = "lane handoff absent or stale";
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const file = readContext(contextPath(env));
      if (file.mtime > at) {
        validateContext(file, expectedSnapshot(env, s));
        return file;
      }
    } catch (e) {
      reason = e.message;
    }
    await sleep(1e3);
  }
  throw new Error(`lane handoff timed out: ${reason}`);
}
async function ownContext(env, s) {
  if (cached(env, s)) return contextPath(env);
  const at = await request(env, s);
  const file = await waitForContext(env, s, at);
  const current = await collect(env);
  if (JSON.stringify(current.git) !== JSON.stringify(s.git)) throw new Error("tree changed while writing lane handoff");
  atomicJson(receiptPath(env), { version: version(current), digest: file.digest, mtime: file.mtime });
  if (JSON.stringify(current) !== JSON.stringify(s)) throw new Error("lane wrote handoff; wait until idle and review again");
  return contextPath(env);
}
function verifyOwnContext(env, s) {
  if (!cached(env, s)) throw new Error("lane handoff no longer matches session/tree evidence");
}

// src/lanes/reap/safe-quit.ts
function ready(s, env) {
  if (env.ctx.now().getTime() - (s.lastWrite || 0) < 18e4) throw new Error("quit refused: session wrote less than 180s ago");
  if (!s.pid || !s.tty) throw new Error("quit identity missing");
}
async function revalidate(env, s, to) {
  await recipient(env, to);
  const fresh3 = await collect(env);
  if (fresh3.asks.length || fresh3.keeps.length) throw new Error("quit refused: safety evidence changed");
  if (fingerprint(fresh3) !== fingerprint(s)) throw new Error("quit refused: safety evidence changed");
  verifyOwnContext(env, fresh3);
}
async function exited(env, pid) {
  const probe = await env.ctx.run("ps", ["-p", String(pid)], { timeoutMs: 2e3 });
  if (probe.timedOut) throw new Error("quit exit could not be confirmed");
  if (probe.code === 1) return true;
  if (probe.code !== 0) throw new Error("quit exit could not be confirmed");
  return false;
}
async function awaitExit(env, pid) {
  const sleep = env.ctx.sleep || ((ms) => new Promise((resolve12) => setTimeout(resolve12, ms)));
  for (let attempt = 0; attempt < 5; attempt++) {
    if (await exited(env, pid)) return;
    await sleep(200);
  }
  throw new Error("pi did not exit after /quit; active metadata unchanged");
}
async function safeQuit(env, s, to) {
  ready(s, env);
  const backend = terminalBackend(detectBackend("auto", env.ctx));
  const outcome = await backend.quit(env.ctx, s.tty, () => revalidate(env, s, to));
  if (outcome !== "sent") throw new Error(`quit refused: ${outcome}`);
  await awaitExit(env, s.pid);
}

// src/lanes/reap/archive.ts
import { copyFileSync, existsSync as existsSync5, lstatSync as lstatSync3, mkdirSync as mkdirSync6, readFileSync as readFileSync9, readdirSync as readdirSync8, unlinkSync } from "node:fs";
import { dirname as dirname4, isAbsolute as isAbsolute4, join as join21, relative as relative5, resolve as resolve5 } from "node:path";

// src/lanes/reap/closure.ts
import { appendFileSync, mkdirSync as mkdirSync5 } from "node:fs";
import { join as join20 } from "node:path";
function pauseClaims(env, s, record2) {
  const path = join20(env.ctx.piAgentDir, "issue-work/registry.jsonl");
  const latest = registry(optionalText(path) || "");
  for (const claim of s.claims.filter((claim2) => claim2.state !== "done")) {
    const current = latest.find((value) => value.repo.toLowerCase() === claim.repo.toLowerCase() && value.issue === claim.issue);
    if (JSON.stringify(current) !== JSON.stringify(claim)) throw new Error("claim changed before pause; inspect closure");
    const event = {
      ...claim,
      ts: record2.ts,
      state: "paused",
      sessionFile: s.sessionFile,
      note: `Paused by lanes reap; takeover by ${record2.to}; handoff: ${record2.handoff}`
    };
    appendFileSync(path, `
${JSON.stringify(event)}
`);
  }
}
function tryPauseClaims(env, s, record2) {
  try {
    pauseClaims(env, s, record2);
  } catch (e) {
    record2.claimPauseError = e.message;
    env.ctx.err(`Warning: ${env.lane.id}: could not pause claims after exit: ${record2.claimPauseError}`);
  }
}
async function recordClosure(env, s, target) {
  const { root, lane, c, ctx } = env;
  const record2 = {
    id: lane.id,
    ground: "takeover",
    verdict: "retire",
    ts: ctx.now().toISOString(),
    sha: s.git.head,
    sessionFile: s.sessionFile,
    handoff: contextPath(env),
    archive: target.archive,
    to: target.to,
    evidence: `Accepted takeover; clean foreground /quit and exit confirmed; tree=${s.git.digest}`
  };
  tryPauseClaims(env, s, record2);
  mkdirSync5(join20(root, "coordinator"), { recursive: true });
  appendFileSync(
    join20(root, "coordinator/STATE.md"),
    `
- ${record2.ts} ${lane.id}: takeover by ${target.to}; handoff ${record2.handoff}; SHA ${record2.sha}.
`
  );
  appendFileSync(join20(root, ".state/reaped.log"), `${JSON.stringify(record2)}
`);
  await backendFor(c, ctx, root).send({
    from: lane.id,
    to: effectiveParent(lane, c),
    topic: "lane-closed",
    body: `${lane.id} closed (takeover by ${target.to}). Handoff: ${record2.handoff}. Archive: ${target.archive}.`
  });
}

// src/lanes/reap/archive.ts
function checkRetirement(lane, c, root) {
  if (c.lanes.some((l) => !l.retired && effectiveParent(l, c) === lane.id)) throw new Error("retirement would orphan active children; reparent first");
  const prompt = relative5(root, resolve5(root, lane.prompt));
  if (prompt.startsWith("..") || isAbsolute4(prompt)) throw new Error("prompt outside coordination root cannot be archived");
}
async function archive(env, s, to) {
  const { c, lane, root, ctx } = env;
  checkRetirement(lane, c, root);
  const stamp = ctx.now().toISOString().replace(/[:.]/g, "-");
  const dest = join21(root, ".state/retired", stamp, lane.id);
  if (existsSync5(join21(dest, "closure.json"))) throw new Error("retirement archive already exists; inspect before retrying");
  const dir = expand(c.messages.dir, c, root, ctx.home);
  const sources = [];
  const add2 = (path, target) => {
    if (existsSync5(path)) sources.push({ path, dest: join21(dest, target) });
  };
  add2(resolve5(root, lane.prompt), `prompts/${lane.id}.md`);
  add2(join21(dir, "status", `${lane.id}.status`), `messages/status/${lane.id}.status`);
  add2(join21(dir, `${lane.id}-inbox.marker`), `messages/${lane.id}-inbox.marker`);
  for (const name of readdirSync8(dir)) {
    const parsed = parseMessageName(name);
    if (laneAddressed(parsed, lane)) add2(join21(dir, name), `messages/${name}`);
  }
  const handoff2 = packPath({ root, lane });
  if (existsSync5(handoff2)) for (const name of readdirSync8(handoff2)) add2(join21(handoff2, name), `handoff/${name}`);
  mkdirSync6(dest, { recursive: true });
  atomicJson(join21(dest, "lane.json"), lane);
  sources.forEach(copySource);
  copySource({ path: contextPath(env), dest: join21(dest, "handoff", `${lane.id}.md`) });
  const closure = { id: lane.id, at: ctx.now().toISOString(), ground: "takeover", to, signals: s, worktreePreserved: s.cwd, branchPreserved: lane.branch };
  atomicJson(join21(dest, "closure.json"), closure);
  await recordClosure(env, s, { to, archive: dest });
  lane.retired = true;
  lane.stateFile = relative5(root, join21(dest, "closure.json"));
  saveConfig(root, c);
  sources.forEach(removeUnchanged);
  return dest;
}
function copySource(source) {
  if (!lstatSync3(source.path).isFile()) throw new Error(`archive source is not a regular file: ${source.path}`);
  source.body = readFileSync9(source.path);
  mkdirSync6(dirname4(source.dest), { recursive: true });
  copyFileSync(source.path, source.dest);
}
function removeUnchanged(source) {
  if (source.body && readFileSync9(source.path).equals(source.body)) unlinkSync(source.path);
}
function laneAddressed(parsed, lane) {
  if (!parsed) return false;
  return parsed.to.length === 1 && parsed.to[0] === lane.id;
}

// src/lanes/reap/verdict.ts
function topReasons(reasons) {
  return [...new Set(reasons)].slice(0, 3).join("; ");
}
function liveActivity(reasons) {
  const live = /* @__PURE__ */ new Set(["subagent running", "busy child process", "job/watch running (log open)", "job/watch running (session snapshot)"]);
  return reasons.some((reason) => live.has(reason));
}
function keep(s) {
  return { verdict: "keep", reason: topReasons(s.keeps), notes: [...new Set(s.asks)] };
}
function verdict(s) {
  const result2 = decide(s);
  if (!s.helpers?.length) return result2;
  const kinds = [...new Set(s.helpers)].sort().map((kind) => `${kind}=${s.helpers.filter((value) => value === kind).length}`);
  return { ...result2, notes: [...result2.notes ?? [], `helpers (${s.helpers.length}): ${kinds.join(", ")}`] };
}
function decide(s) {
  if (liveActivity(s.keeps)) return keep(s);
  if (s.asks.length) return { verdict: "ask", reason: topReasons(s.asks) };
  if (s.keeps.length) return keep(s);
  if (s.finished) return { verdict: "retire", ground: "finished", reason: "finished: all machine evidence proves completion" };
  if (s.takeover) return { verdict: "retire", ground: "takeover", reason: "takeover validated" };
  return { verdict: "handoff", reason: "idle; delivery acknowledgements and candidate ownership unknown; takeover required" };
}

// src/lanes/commands/reap.ts
function validateArgs(args, opts, c) {
  if (args.length > 1) throw new UsageError("reap accepts one active lane ID");
  validateId(args[0], c);
  if (opts.apply && opts["dry-run"]) throw new UsageError("choose --apply or --dry-run");
  return idleMinutes2(opts, c);
}
async function applyRow(row, env, opts) {
  const { lane, c, root, ctx } = env;
  checkRetirement(lane, c, root);
  const to = opts["handoff-to"] || readPack({ root, lane })?.to || handoffRecipient(lane, c);
  await recipient(env, to);
  await ownContext(env, row.signals);
  const pack = await prepare(env, to, row.signals);
  row.pack = relative6(root, packPath({ root, lane }));
  if (pack.acceptance?.from !== to || pack.acceptance?.fingerprint !== fingerprint(row.signals)) {
    row.reason = `takeover request sent to ${to}; explicit acceptance required`;
    return;
  }
  await recipient(env, to);
  await safeQuit(env, row.signals, to);
  row.pack = relative6(root, await archive(env, row.signals, to));
  row.verdict = "retire";
  row.ground = "takeover";
  row.reason = `takeover accepted by ${to}; /quit exit confirmed; archived`;
}
async function planRow(env, opts) {
  const signals = await collect(env);
  const row = { id: env.lane.id, ...verdict(signals), signals };
  if (!opts.apply || row.verdict !== "handoff") return row;
  try {
    await applyRow(row, env, opts);
  } catch (e) {
    row.verdict = "ask";
    row.reason = e.message;
    row.failed = true;
  }
  return row;
}
function noteText(notes) {
  return notes?.length ? ` [notes: ${notes.join("; ")}]` : "";
}
function display(rows, json, ctx) {
  if (json) {
    ctx.out(JSON.stringify(rows));
    return;
  }
  ctx.out("LANE	VERDICT	REASON");
  for (const row of rows) {
    const notes = noteText(row.notes);
    ctx.out(`${row.id}	${row.verdict}${row.ground ? ` (${row.ground})` : ""}	${row.reason}${notes}`);
  }
}
async function reap(args, opts, env) {
  const { c, root, ctx } = env;
  const minutes = validateArgs(args, opts, c);
  const rows = [];
  const active = laneTree(c).reverse().map((row) => row.lane).filter((l) => !l.closed && (!args[0] || l.id === args[0]));
  for (const lane of active) rows.push(await planRow({ c, lane, root, ctx, minutes }, opts));
  const summaries = summary(rows.map((row) => row.signals), env);
  atomicJson(join22(root, ".state/reap-plan.json"), { at: ctx.now().toISOString(), minutes, rows, summaries });
  display(rows, Boolean(opts.json), ctx);
  if (!opts.json) for (const item of summaries) ctx.out(summaryLine(item));
  return rows.some((row) => row.failed) ? 2 : 0;
}
function validateId(id, c) {
  if (!id) return;
  if (!c.lanes.some((l) => l.id === id && !l.retired)) throw new UsageError("reap accepts one active lane ID");
}
function idleMinutes2(opts, c) {
  const minutes = Number(opts.minutes ?? c.idle?.minutes ?? 75);
  if (!Number.isFinite(minutes) || minutes < 1) throw new UsageError("--minutes must be positive");
  return minutes;
}

// src/lanes/commands/snooze.ts
import { mkdirSync as mkdirSync7, unlinkSync as unlinkSync2, writeFileSync as writeFileSync5 } from "node:fs";
import { join as join23 } from "node:path";
async function snooze2(args, opts, env) {
  const { c, root, ctx } = env;
  const lane = c.lanes.find((l) => l.id === args[0] && !l.retired);
  if (invalidRequest(args, lane, opts)) throw new UsageError("snooze requires ID and --until ISO|+90m or --clear");
  const dir = join23(root, ".state/snooze");
  const path = join23(dir, lane.id);
  if (opts.clear) {
    clear(path);
    ctx.out(`snooze cleared ${lane.id}`);
    return 0;
  }
  const date = until(opts.until, ctx);
  if (!Number.isFinite(date) || date <= ctx.now().getTime()) {
    throw new UsageError("--until must be a future ISO timestamp or +90m");
  }
  mkdirSync7(dir, { recursive: true });
  writeFileSync5(path, new Date(date).toISOString() + "\n");
  ctx.out(`snoozed ${lane.id} until ${new Date(date).toISOString()}`);
  return 0;
}
function invalidRequest(args, lane, opts) {
  if (args.length !== 1 || !lane) return true;
  return Boolean(opts.clear) === Boolean(opts.until);
}
function until(value, ctx) {
  const relative8 = /^\+(\d+)m$/.exec(value);
  return relative8 ? ctx.now().getTime() + Number(relative8[1]) * 6e4 : Date.parse(value);
}
function clear(path) {
  try {
    unlinkSync2(path);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}

// src/lanes/commands/init.ts
import { existsSync as existsSync6, mkdirSync as mkdirSync8, readFileSync as readFileSync11, writeFileSync as writeFileSync6 } from "node:fs";
import { dirname as dirname5, join as join25, resolve as resolve6 } from "node:path";

// src/lanes/templates.ts
import { readFileSync as readFileSync10 } from "node:fs";
import { join as join24 } from "node:path";
function renderTemplate(text2, vars) {
  return text2.replace(/\{\{(\w+)\}\}/g, (token, name) => Object.hasOwn(vars, name) ? String(vars[name]) : token);
}
function readTemplate(ctx, name) {
  return readFileSync10(join24(ctx.templatesDir, name), "utf8");
}
function templateVars(c, ctx, root) {
  const messages2 = expand(c.messages.dir, c, root, ctx.home);
  return {
    root,
    root_sh: shellQuote(root),
    messages_sh: shellQuote(messages2),
    coordinator_sh: shellQuote(c.coordinator.id),
    coordinator: c.coordinator.id,
    maxRunning: c.coordinator.maxRunning,
    rules: join24(root, "rules.md"),
    messages: messages2,
    watches: join24(root, "coordinator/WATCHES.md"),
    handoff: join24(root, "coordinator/handoff-protocol.md")
  };
}

// src/lanes/commands/init.ts
async function init(args, opts, ctx) {
  const root = resolve6(ctx.cwd, args[0] || ".");
  const configPath = join25(root, "lanes.json");
  const c = existsSync6(configPath) ? loadConfig(root) : defaults(root, ctx.home, opts["repos-root"]);
  if (!existsSync6(configPath)) {
    c.coordinator.id = opts.coordinator || c.coordinator.id;
    c.terminal.backend = opts.terminal || c.terminal.backend;
    c.launch.preapproveMcp = opts["preapprove-mcp"] === "true" || preapprovalDefault(ctx.templatesDir);
    c.launch.approveProjectTrust = opts["approve-project-trust"] === "true";
  }
  validate(c);
  const vars = templateVars(c, ctx, root);
  const put = (rel, content) => {
    const path = join25(root, rel);
    mkdirSync8(dirname5(path), { recursive: true });
    if (existsSync6(path)) ctx.out(`kept ${path}`);
    else {
      writeFileSync6(path, content, { flag: "wx" });
      ctx.out(`created ${path}`);
    }
  };
  put("lanes.json", `${JSON.stringify(c, null, 2)}
`);
  for (const [source, dest] of [["rules.md", "rules.md"], ["coordinator.md", "prompts/coordinator.md"], ...["WATCHES.md", "handoff-protocol.md", "NOW.md", "STATE.md"].map((n) => [n, `coordinator/${n}`])]) {
    put(dest, renderTemplate(readTemplate(ctx, source), vars));
  }
  const status2 = join25(root, "messages/status");
  const hadStatus = existsSync6(status2);
  mkdirSync8(status2, { recursive: true });
  ctx.out(`${hadStatus ? "kept" : "created"} ${status2}`);
  const ignore = join25(root, ".gitignore");
  const text2 = existsSync6(ignore) ? readFileSync11(ignore, "utf8") : "";
  const missing = [".state/", "messages/"].filter((s) => !text2.split(/\r?\n/).includes(s));
  if (missing.length) {
    writeFileSync6(ignore, `${text2}${text2 && !text2.endsWith("\n") ? "\n" : ""}${missing.join("\n")}
`);
    ctx.out(`created ${ignore}`);
  } else ctx.out(`kept ${ignore}`);
  rememberRoot(root, ctx, true);
  return 0;
}

// src/lanes/commands/adopt.ts
import { existsSync as existsSync8, readFileSync as readFileSync13 } from "node:fs";
import { join as join27, resolve as resolve7 } from "node:path";

// src/lanes/adopt/discover.ts
import { basename as basename3, join as join26 } from "node:path";
async function discover(ctx, entries, excluded, coordinatorId) {
  const rows = [];
  for (const p of await runningPi(ctx)) {
    const row = { pid: p.pid, tty: await ttyOf(ctx, p.pid) ?? "?", cwd: absolute(ctx, p.cwd), warnings: [] };
    rows.push(row);
    if (excluded.includes(row.tty)) {
      row.excluded = true;
      row.warnings.push("excluded");
      continue;
    }
    await inspect(row, entries, ctx, coordinatorId);
    warnId(row);
  }
  markDuplicates(rows, "id", "duplicate id");
  markDuplicates(rows, "cwd", "two lanes in one cwd");
  markDuplicates(rows, "sessionId", "duplicate session identity");
  return rows;
}
async function inspect(row, entries, ctx, coordinatorId) {
  try {
    await identify(row, entries, ctx);
    if (row.id !== coordinatorId) await gitIdentity(row, ctx);
  } catch (e) {
    row.warnings.push(e.message);
  }
}
function warnId(row) {
  if (!row.id) row.warnings.push("unmapped");
  else if (!validId(row.id) || row.id === "ALL") row.warnings.push("unsupported id, rename the lane");
}
async function gitIdentity(row, ctx) {
  const remote = await ctx.run("git", ["-C", row.cwd, "remote", "get-url", "origin"], { timeoutMs: 5e3 });
  const branch = await ctx.run("git", ["-C", row.cwd, "rev-parse", "--abbrev-ref", "HEAD"], { timeoutMs: 5e3 });
  row.repo = remote.code === 0 ? repoName(remote.stdout.trim()) : void 0;
  discoverBranch(row, branch);
  if (row.branch && !row.repo) row.warnings.push("origin repo unknown");
}
function discoverBranch(row, probe) {
  const branch = probe.stdout.trim();
  if (!validGitBranch(probe)) {
    row.warnings.push("not a git repo");
    return;
  }
  if (branch === "HEAD") {
    row.warnings.push("detached HEAD");
    return;
  }
  row.branch = branch;
}
function validGitBranch(probe) {
  return probe.code === 0 && !probe.timedOut && !!probe.stdout.trim();
}
async function identify(row, entries, ctx) {
  const signals = { cwd: row.cwd, pid: row.pid, procStart: await processStart(row.pid, ctx) };
  resolveAdoptSession(signals, ctx);
  row.sessionId = signals.sessionId;
  const map = identityMap(row.sessionId, ctx);
  const candidates = entries.filter((e) => e.tty === row.tty);
  if (candidates.some((e) => ![row.cwd, basename3(row.cwd)].includes(e.worktree))) throw new Error("conflict: inventory worktree differs from cwd");
  applyInventory(row, map, candidates);
}
function identityMap(sessionId, ctx) {
  const text2 = optionalText(join26(ctx.piAgentDir, "user-questions/lanes", `${sessionId}.json`));
  if (text2 === void 0) return void 0;
  const map = JSON.parse(text2);
  if (!validIdentity(map, sessionId)) throw new Error("conflict: invalid lane identity map");
  return map;
}
function validIdentity(map, sessionId) {
  return map && map.sessionId === sessionId && typeof map.lane === "string" && !!map.lane;
}
function applyInventory(row, map, candidates) {
  const ids = [...new Set(candidates.map((e) => e.id))];
  row.id = map?.lane;
  row.source = map ? "identity map" : void 0;
  const disagreement = map ? ids.some((id) => id !== map.lane) : false;
  if (ids.length > 1 || disagreement) {
    row.warnings.push("conflict: inventory and identity map disagree");
    return;
  }
  if (!map && ids.length === 1) {
    row.id = ids[0];
    row.source = "inventory";
  }
}
function markDuplicates(rows, field2, warning) {
  const active = rows.filter((r) => !r.excluded && r[field2]);
  for (const row of active) if (active.filter((other) => other[field2] === row[field2]).length > 1) row.warnings.push(warning);
}
function repoName(remote) {
  const match = /(?:[:/])([^/:\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(remote);
  return match?.[1];
}

// src/lanes/adopt/inventory.ts
import { readFileSync as readFileSync12 } from "node:fs";
function inventory(path) {
  if (!path) return [];
  const rows = readFileSync12(path, "utf8").split("\n").filter((l) => l.trim().startsWith("|"));
  const cells = (line) => line.split("|").slice(1, -1).map((s) => s.trim().replace(/^`|`$/g, ""));
  const header = rows.findIndex((l) => {
    const c = cells(l);
    return c.includes("tty") && c.includes("worktree") && c.includes("lane");
  });
  if (header < 0) throw new Error("inventory must have tty / worktree / lane columns");
  const keys = cells(rows[header]);
  return rows.slice(header + 1).map((line) => entry(cells(line), keys)).filter((e) => e !== void 0);
}
function entry(c, keys) {
  const tty = c[keys.indexOf("tty")];
  if (!/^(?:ttys)?\d+$/.test(tty)) return void 0;
  return { tty: tty.startsWith("ttys") ? tty : `ttys${tty.padStart(3, "0")}`, worktree: c[keys.indexOf("worktree")], id: c[keys.indexOf("lane")] };
}

// src/lanes/adopt/roles.ts
function requestedRoles(value, coordinatorId) {
  const roles = /* @__PURE__ */ new Map();
  if (value === void 0) return roles;
  for (const assignment of value.split(",")) {
    const [id, role] = roleAssignment(assignment);
    if (id === coordinatorId) throw new UsageError("--role cannot target the coordinator");
    if (roles.has(id) && roles.get(id) !== role) throw new UsageError(`conflicting --role for ${id}`);
    roles.set(id, role);
  }
  return roles;
}
function requestedOrchestrates(value, coordinatorId) {
  const result2 = /* @__PURE__ */ new Map();
  for (const assignment of value?.split(";") ?? []) {
    const [id, repos, extra] = assignment.split("=");
    if (!validId(id) || id === coordinatorId || !repos || extra !== void 0 || !repos.split(",").every(validRepo)) {
      throw new UsageError("invalid --orchestrates; expected ID=owner/repo,owner/repo for a repo-orch");
    }
    result2.set(id, [.../* @__PURE__ */ new Set([...result2.get(id) ?? [], ...repos.split(",")])]);
  }
  return result2;
}
function roleAssignment(value) {
  const [id, role, extra] = value.split("=");
  if (!validId(id) || extra !== void 0) throw new UsageError("invalid --role; expected ID=role");
  if (!["lane", "repo-orch", "sub-orch"].includes(role)) throw new UsageError("invalid --role; expected lane, repo-orch or sub-orch");
  return [id, role];
}

// src/lanes/adopt/proposal.ts
import { existsSync as existsSync7 } from "node:fs";
import { basename as basename4, dirname as dirname6, relative as relative7 } from "node:path";
function mergeDiscovered(c, rows, options) {
  for (const row of rows) {
    if (row.id && !row.excluded) mergeLane(row, { c, ...options });
    row.skipped = blockingWarnings(row).join("; ") || void 0;
  }
}
function mergeLane(row, env) {
  const { c } = env;
  if (row.id === c.coordinator.id) {
    mergeCoordinator(row, env);
    return;
  }
  const existing = c.lanes.find((l) => l.id === row.id);
  if (existing) {
    compareStored(row, existing, env);
    return;
  }
  if (!validNewId(row.id)) row.warnings.push("unsupported id, rename the lane");
  if (blockingWarnings(row).length) return;
  insertLane(row, env);
}
function mergeCoordinator(row, { c, root, ctx, existingConfig }) {
  if (existingConfig) {
    const stored = configuredDirectory(expand(c.coordinator.cwd, c, root, ctx.home), ctx);
    compareValue(row, "cwd", stored, row.cwd);
    return;
  }
  if (blockingWarnings(row).length) return;
  Object.assign(c.coordinator, { cwd: row.cwd, tty: row.tty, sessionId: row.sessionId });
}
function compareStored(row, lane, env) {
  const stored = configuredDirectory(laneDir(lane, env.c, env.root, env.ctx), env.ctx);
  compareValue(row, "cwd", stored, row.cwd);
  compareValue(row, "repo", lane.repo, row.repo);
  compareValue(row, "branch", lane.branch, row.branch);
  compareValue(row, "role", lane.role ?? "lane", env.roles.get(lane.id));
  if (!blockingWarnings(row).length && env.orchestrates?.has(lane.id)) lane.orchestrates = env.orchestrates.get(lane.id);
}
function blockingWarnings(row) {
  return row.warnings.filter((w) => !["not a git repo", "detached HEAD", "origin repo unknown"].includes(w));
}
function compareValue(row, field2, stored, found) {
  if (found !== void 0 && stored !== found) row.warnings.push(`conflict: stored ${field2} ${stored}, found ${found}`);
}
function insertLane(row, env) {
  if (directoryConflict(row, env)) {
    row.warnings.push("conflict: existing lane directory or retired id");
    return;
  }
  if (orchestratorConflict(row, env)) {
    row.warnings.push("conflict: existing repository orchestrator");
    return;
  }
  env.c.lanes.push(adoptedLane(row, env));
}
function directoryConflict(row, { c, root, ctx }) {
  return c.lanes.filter((l) => l.id !== row.id && !l.retired).some((l) => configuredDirectory(laneDir(l, c, root, ctx), ctx) === row.cwd);
}
function discoveredRole(row, env) {
  return env.roles.get(row.id) ?? (row.id.startsWith("R-") ? "repo-orch" : "lane");
}
function orchestratorConflict(row, env) {
  const repos = orchestratedRepos(adoptedLane(row, env)).map((repo) => repo.toLowerCase());
  const others = env.c.lanes.filter((l) => !l.retired && l.id !== row.id);
  return others.some((l) => orchestratedRepos(l).some((repo) => repos.includes(repo.toLowerCase())));
}
function adoptedLane(row, env) {
  const { c, root, ctx } = env;
  const lane = {
    id: row.id,
    role: discoveredRole(row, env),
    ...env.orchestrates?.has(row.id) ? { orchestrates: env.orchestrates.get(row.id) } : {},
    ...row.repo ? { repo: row.repo } : {},
    ...row.branch ? { branch: row.branch } : {},
    worktree: basename4(row.cwd),
    group: null,
    prompt: `prompts/${row.id}.md`
  };
  const managed = configuredDirectory(expand(c.worktreesDir, c, root, ctx.home), ctx);
  if (!row.repo || !row.branch) return { ...lane, cwd: row.cwd };
  if (dirname6(row.cwd) === managed) {
    lane.worktree = relative7(managed, row.cwd);
    delete lane.cwd;
  } else lane.cwd = row.cwd;
  return lane;
}
function configuredDirectory(path, ctx) {
  return existsSync7(path) ? absolute(ctx, path) : path;
}
function missingLanes(c, rows) {
  const found = new Set(rows.filter((r) => !r.excluded).map((r) => r.id));
  return [c.coordinator.id, ...c.lanes.map((l) => l.id)].filter((id) => !found.has(id));
}
function printProposal({ rows, missing, before, after }, ctx) {
  ctx.out("LANE	TTY	CWD	SESSION	ID SOURCE	WARNINGS");
  for (const r of rows) ctx.out([r.id ?? "?", r.tty, r.cwd, r.sessionId ?? "?", r.source ?? "?", r.warnings.join("; ")].join("	"));
  for (const id of missing) ctx.out(`${id}	?	?	?	?	missing (preserved)`);
  const active = rows.filter((r) => !r.excluded);
  const mapped2 = active.filter((r) => r.id && !r.skipped).length;
  const unmapped = active.filter((r) => !r.id).length;
  ctx.out(`found=${active.length} mapped=${mapped2} unmapped=${unmapped} conflicts=${active.length - mapped2 - unmapped} excluded=${rows.length - active.length}`);
  for (const row of rows.filter((r) => r.skipped)) ctx.out(`${row.id ?? "?"}	${row.tty}	skipped: ${row.skipped}`);
  if (before === after) {
    ctx.out("lanes.json: no changes");
    return;
  }
  ctx.out("--- lanes.json (existing)\n+++ lanes.json (proposed)");
  ctx.out(`@@ -1,${before ? before.trimEnd().split("\n").length : 0} +1,${after.trimEnd().split("\n").length} @@`);
  if (before) ctx.out(before.trimEnd().split("\n").map((l) => `-${l}`).join("\n"));
  ctx.out(after.trimEnd().split("\n").map((l) => `+${l}`).join("\n"));
}

// src/lanes/commands/adopt.ts
async function adopt(opts, ctx) {
  const root = await adoptionRoot(opts.dir, ctx);
  const path = join27(root, "lanes.json");
  const exists = existsSync8(path);
  const c = exists ? loadConfig(root) : defaults(root, ctx.home);
  configure(c, opts, root, ctx);
  const excluded = excludedTtys(opts);
  const entries = inventory(opts.inventory ? resolve7(ctx.cwd, opts.inventory) : void 0);
  const roles = requestedRoles(opts.role, c.coordinator.id);
  const rows = await discover(ctx, entries, excluded, c.coordinator.id);
  const orchestrates = requestedOrchestrates(opts.orchestrates, c.coordinator.id);
  mergeDiscovered(c, rows, { root, ctx, existingConfig: exists, roles, orchestrates });
  for (const [id, repos] of orchestrates) {
    const lane = c.lanes.find((l) => l.id === id);
    if (lane?.role !== "repo-orch" || JSON.stringify(lane.orchestrates) !== JSON.stringify(repos)) {
      throw new UsageError(`--orchestrates requires a mapped repo-orch: ${id}`);
    }
  }
  validate(c, root, ctx.home);
  const before = exists ? readFileSync13(path, "utf8") : "";
  const after = JSON.stringify(c, null, 2) + "\n";
  printProposal({ rows, missing: missingLanes(c, rows), before, after }, ctx);
  if (!opts.write) return 0;
  if (before !== after) {
    saveConfig(root, c);
    ctx.out(`wrote ${path}`);
  }
  rememberRoot(root, ctx);
  return 0;
}
function configure(c, opts, root, ctx) {
  c.coordinator.id = selectedCoordinator(opts.coordinator, c.coordinator.id);
  if (!validCoordinator(c)) throw new UsageError("invalid or reserved coordinator id");
  if (opts.messages) c.messages.dir = expand(opts.messages, c, root, ctx.home);
}
function selectedCoordinator(requested, current) {
  if (requested === void 0 || requested === current) return current;
  if (!validNewId(requested)) throw new UsageError("invalid or reserved coordinator id");
  return requested;
}
function validCoordinator(c) {
  return validId(c.coordinator.id) && c.coordinator.id !== "ALL" && !c.lanes.some((l) => l.id === c.coordinator.id);
}
function excludedTtys(opts) {
  const excluded = opts["exclude-tty"]?.split(",") ?? [];
  if (excluded.some((tty) => !/^ttys\d+$/.test(tty))) throw new UsageError("--exclude-tty requires ttysNNN");
  return excluded;
}
async function adoptionRoot(dir, ctx) {
  try {
    return await findRoot(dir, ctx);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    return resolve7(ctx.cwd);
  }
}

// src/lanes/commands/add.ts
import { existsSync as existsSync10, mkdirSync as mkdirSync9, writeFileSync as writeFileSync7 } from "node:fs";
import { dirname as dirname7, join as join29, resolve as resolve8 } from "node:path";

// src/lanes/preapprove.ts
import { existsSync as existsSync9, readFileSync as readFileSync14 } from "node:fs";
import { join as join28 } from "node:path";
var SUPPORTED_MAJORS = [5];
async function preapprove(ctx, cwd, enabled) {
  if (!enabled) {
    ctx.out("MCP preapproval is off; enable with lanes init --preapprove-mcp for a new folder, or set launch.preapproveMcp to true in lanes.json.");
    return;
  }
  const files = [".mcp.json", ".pi/mcp.json"].filter((f) => existsSync9(join28(cwd, f)));
  if (!files.length) return;
  const skip = (reason2) => ctx.err(`MCP preapproval skipped: ${reason2}; pi will ask once per server when the lane starts.`);
  let reason = "adapter not found";
  try {
    const adapter = join28(ctx.piAgentDir, "npm/node_modules/pi-mcp-adapter");
    const pkg = JSON.parse(readFileSync14(join28(adapter, "package.json"), "utf8"));
    if (!SUPPORTED_MAJORS.includes(Number(String(pkg.version).split(".")[0]))) {
      reason = `adapter ${pkg.version} not supported (supports ${SUPPORTED_MAJORS.join(", ")}.x)`;
      throw new Error(reason);
    }
    reason = "adapter API changed";
    const mod = await ctx.loadModule(join28(adapter, "dist/project-server-trust.js"));
    if (typeof mod.approveProjectServer !== "function" || typeof mod.hashProjectServerDefinition !== "function") throw new Error(reason);
    for (const file of files) {
      let servers;
      try {
        servers = JSON.parse(readFileSync14(join28(cwd, file), "utf8")).mcpServers ?? {};
      } catch {
        skip(`invalid ${file} (${join28(cwd, file)})`);
        continue;
      }
      for (const [name, def] of Object.entries(servers)) {
        const hash = await mod.hashProjectServerDefinition(def);
        await mod.approveProjectServer(cwd, name, def);
        ctx.out(`approved ${file} ${name} ${String(hash).slice(0, 12)}`);
      }
    }
  } catch {
    skip(reason);
  }
}

// src/lanes/commands/add.ts
async function add(id, opts, c, root, ctx) {
  validateInput(id, opts, c);
  const lane = newLane(id, opts);
  validate({ ...c, lanes: [...c.lanes, lane] });
  const orchestration2 = planOrchestration(lane, opts, c);
  const { orchestrator, candidate, siblings } = orchestration2;
  if (orchestrator) lane.parent = orchestrator.id;
  const env = { c, root, ctx };
  const code = await createWorktree(lane, opts, env);
  if (code !== 0) return code;
  if (candidate && await createWorktree(candidate, opts, env) !== 0) return 1;
  if (orchestrator) await assignOrchestrator(orchestration2, env);
  else if (siblings.length) ctx.err(`warning: ${siblings.length + 1} lanes, no repo-orch`);
  saveConfig(root, c);
  ctx.out(`next: lanes start ${id}`);
  return 0;
}
function validateInput(id, opts, c) {
  const key = id.toLowerCase();
  if (!validNewId(id) || ["all", c.messages.broadcast.toLowerCase(), c.coordinator.id.toLowerCase()].includes(key)) {
    throw new UsageError("invalid lane id");
  }
  if (c.lanes.some((l) => l.id.toLowerCase() === key)) throw new Error(`lane ${id} already exists`);
  validateRepo(opts.repo);
  validateIssueAndGoal(opts);
}
function validateRepo(repo) {
  if (!repo || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    throw new UsageError("invalid repo (expected owner/name)");
  }
  if (repo.split("/").some((s) => [".", ".."].includes(s))) {
    throw new UsageError("invalid repo (expected owner/name)");
  }
}
function validateIssueAndGoal(opts) {
  if (invalidIssue(opts.issue)) {
    throw new UsageError("invalid issue");
  }
  if (opts.goal !== void 0 && !opts.goal.trim()) throw new UsageError("invalid goal");
}
function newLane(id, opts) {
  const repo = opts.repo;
  const name = repo.split("/")[1];
  const lower = id.toLowerCase();
  const worktree = `${lower}-${name.toLowerCase()}`;
  const branch = opts.branch || defaultBranch(lower, worktree, opts);
  return {
    id,
    repo,
    ...opts.issue ? { issue: Number(opts.issue) } : {},
    ...opts.goal ? { goal: opts.goal } : {},
    group: opts.group || null,
    worktree,
    branch,
    prompt: `prompts/${id}.md`
  };
}
function defaultBranch(lower, worktree, opts) {
  if (opts.issue) return `${lower}-issue-${Number(opts.issue)}`;
  return opts.goal ? `${lower}-${slug(opts.goal)}` : worktree;
}
function planOrchestration(lane, opts, c) {
  const siblings = c.lanes.filter((l) => !l.retired && l.repo === lane.repo);
  const current = repoOrchestrator(c, lane.repo);
  if (opts.orchestrator && opts["no-orchestrator"]) {
    throw new UsageError("choose --orchestrator or --no-orchestrator");
  }
  if (opts.orchestrator) {
    if (current && current.id !== opts.orchestrator) throw new UsageError("repository already has a repo-orch");
    return { siblings, orchestrator: promotedOrchestrator(siblings, opts.orchestrator) };
  }
  if (!needsOrchestrator({ current, siblings }, opts)) return { siblings, orchestrator: current };
  const candidate = newOrchestrator(lane, opts, c);
  return { siblings, orchestrator: candidate, candidate };
}
function promotedOrchestrator(siblings, id) {
  const orchestrator = siblings.find((l) => l.id === id);
  if (!orchestrator) throw new UsageError("--orchestrator must name an existing lane in the repository");
  if (siblings.some((l) => l.role === "repo-orch" && l.id !== orchestrator.id)) {
    throw new UsageError("repository already has a repo-orch");
  }
  return orchestrator;
}
function newOrchestrator(lane, opts, c) {
  const name = lane.repo.split("/")[1];
  const id = opts["orchestrator-id"] || `R-${name.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 14)}`;
  const reserved = [lane.id, c.coordinator.id, "ALL", c.messages.broadcast, ...c.lanes.map((l) => l.id)];
  if (!validNewId(id) || reserved.some((existing) => existing.toLowerCase() === id.toLowerCase())) {
    throw new Error("repo-orch ID collision or invalid ID; choose --orchestrator-id");
  }
  const lower = id.toLowerCase();
  return {
    id,
    repo: lane.repo,
    group: null,
    role: "repo-orch",
    parent: c.coordinator.id,
    worktree: lower,
    branch: `${lower}-candidate`,
    prompt: `prompts/${id}.md`
  };
}
async function assignOrchestrator(plan, { c, root, ctx }) {
  const orchestrator = plan.orchestrator;
  orchestrator.role = "repo-orch";
  orchestrator.parent = c.coordinator.id;
  const active = c.lanes.filter((l) => !l.retired && l.repo && orchestratedRepos(orchestrator).includes(l.repo));
  for (const sibling of active.filter((l) => l.id !== orchestrator.id)) sibling.parent = orchestrator.id;
  saveConfig(root, c);
  for (const sibling of plan.siblings.filter((l) => l.id !== orchestrator.id)) {
    await backendFor(c, ctx, root).send({
      from: c.coordinator.id,
      to: sibling.id,
      topic: "repo-orch-assigned",
      body: `Report to ${orchestrator.id} from now on.`
    });
  }
  ctx.out(`next: lanes start ${orchestrator.id}`);
}
async function createWorktree(lane, opts, env) {
  const { c, root, ctx } = env;
  const git2 = (clone2, args, timeoutMs = 1e4) => ctx.run("git", ["-C", clone2, ...args], { timeoutMs });
  const clone = await findClone(lane, opts, env, git2);
  const base = await prepareBase({ clone, lane, opts, env }, git2);
  const wt = laneDir(lane, c, root, ctx);
  await addWorktree({ clone, lane, wt, base }, git2);
  try {
    const lock = await git2(clone, ["worktree", "lock", "--reason", `lanes ${lane.id}`, wt]);
    if (lock.code !== 0) throw new Error(`git worktree lock failed: ${lock.stderr.trim()}`);
    writePrompt({ lane, wt, base }, env);
    c.lanes.push(lane);
    await preapprove(ctx, wt, c.launch.preapproveMcp);
  } catch (e) {
    ctx.err(e.message);
    ctx.err(`undo: git -C ${shellQuote(clone)} worktree unlock ${shellQuote(wt)} && git -C ${shellQuote(clone)} worktree remove ${shellQuote(wt)} && git -C ${shellQuote(clone)} branch -D ${shellQuote(lane.branch)}`);
    return 1;
  }
  return 0;
}
async function findClone(lane, opts, { c, root, ctx }, git2) {
  const [owner, name] = lane.repo.split("/");
  const repos = expand(c.reposRoot, c, root, ctx.home);
  const candidates = [
    opts.path ? resolve8(ctx.cwd, opts.path) : void 0,
    c.repos[lane.repo] ? expand(c.repos[lane.repo], c, root, ctx.home) : void 0,
    join29(repos, name),
    join29(repos, owner, name)
  ].filter((p) => Boolean(p));
  for (const path of candidates) if ((await git2(path, ["rev-parse", "--git-dir"])).code === 0) return path;
  throw new Error(`clone it first: gh repo clone ${lane.repo} ${join29(repos, name)}`);
}
async function prepareBase(input, git2) {
  const { clone, lane, opts, env: { c, ctx } } = input;
  const remote = await git2(clone, ["remote", "get-url", "origin"]);
  if (!remote.stdout.trim().endsWith(lane.repo) && !remote.stdout.trim().endsWith(`${lane.repo}.git`)) {
    ctx.err(`warning: origin does not match ${lane.repo}`);
  }
  const base = opts.base || c.baseBranch;
  const fetch = await git2(clone, ["fetch", "origin"], 12e4);
  const ref = await git2(clone, ["rev-parse", "--verify", `${base}^{commit}`]);
  if (ref.code !== 0) throw new Error(`base ${base} does not resolve`);
  if (fetch.code !== 0) ctx.err(`warning: fetch origin failed; using local ${base}`);
  return base;
}
async function addWorktree(input, git2) {
  const { clone, lane, wt, base } = input;
  if (existsSync10(wt)) throw new Error(`worktree already exists: ${wt}`);
  if ((await git2(clone, ["show-ref", "--verify", "--quiet", `refs/heads/${lane.branch}`])).code === 0) {
    throw new Error(`branch already exists: ${lane.branch}`);
  }
  const created = await git2(clone, ["worktree", "add", "-b", lane.branch, wt, base], 12e4);
  if (created.code !== 0) throw new Error(`git worktree add failed: ${created.stderr.trim()}`);
}
function writePrompt(input, { c, root, ctx }) {
  const { lane, wt, base } = input;
  const { id, repo, branch } = lane;
  const prompt = expand(lane.prompt, c, root, ctx.home);
  mkdirSync9(dirname7(prompt), { recursive: true });
  const template = readTemplate(ctx, lane.role === "repo-orch" ? "repo-orchestrator.md" : "lane.md");
  const vars = {
    ...templateVars(c, ctx, root),
    id,
    repo,
    parent: effectiveParent(lane, c),
    parent_sh: shellQuote(effectiveParent(lane, c)),
    lanes: c.lanes.filter((l) => l.repo === repo).map((l) => l.id).join(", "),
    issue: lane.issue ?? "none",
    goal: lane.goal || "none",
    group: lane.group || "none",
    worktree: wt,
    branch,
    base
  };
  writeFileSync7(prompt, renderTemplate(template, vars), { flag: "wx" });
}
function invalidIssue(issue) {
  if (issue === void 0) return false;
  return !/^\d+$/.test(issue) || Number(issue) < 1;
}
function needsOrchestrator(plan, opts) {
  if (plan.current || !plan.siblings.length) return false;
  return !opts["no-orchestrator"];
}

// src/lanes/commands/resume.ts
import { createHash as createHash5 } from "node:crypto";
import { join as join38, resolve as resolve9 } from "node:path";
import { existsSync as existsSync14, statSync as statSync11 } from "node:fs";

// src/lanes/commands/start.ts
import { existsSync as existsSync11, statSync as statSync9 } from "node:fs";

// src/lanes/retention.ts
import { closeSync as closeSync2, copyFileSync as copyFileSync2, lstatSync as lstatSync5, mkdirSync as mkdirSync11, openSync as openSync2, readdirSync as readdirSync13, renameSync as renameSync5, unlinkSync as unlinkSync4, utimesSync } from "node:fs";
import { join as join34 } from "node:path";

// src/lanes/legacy-prune.ts
import { readdirSync as readdirSync9 } from "node:fs";
import { join as join30 } from "node:path";

// src/lanes/backend-files.ts
function backendOwnedName(name) {
  if (parseMessageName(name)) return true;
  if (name.endsWith("-inbox.marker")) return true;
  return /^(?:status|archive)(?:\/|$)/.test(name);
}

// src/lanes/legacy-prune.ts
function settings({ opts, config, root, ctx }) {
  const hours = Number(opts["legacy-age"] ?? 24);
  if (!Number.isFinite(hours) || hours < 24) throw new UsageError("--legacy-age must be at least 24 hours");
  if (opts.apply && opts["dry-run"]) throw new UsageError("choose --apply or --dry-run");
  const base = archiveDir(config, root, ctx.home);
  return {
    dir: expand(config.messages.dir, config, root, ctx.home),
    destination: config.messages.retention ? base : join30(base, "legacy"),
    cutoff: ctx.now().getTime() - hours * 36e5,
    dryRun: !opts.apply
  };
}
function legacyMessage(name) {
  if (!name.endsWith(".md")) return false;
  if (name.startsWith(".")) return false;
  return !backendOwnedName(name);
}
var LegacyArchive = class {
  options;
  storage;
  constructor(options, storage) {
    this.options = options;
    this.storage = storage;
  }
  directory(path) {
    const info = this.storage.stat(path);
    if (!info) return void 0;
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`not a regular directory: ${path}`);
    return info;
  }
  candidate(name) {
    if (!legacyMessage(name)) return [];
    const path = join30(this.options.dir, name);
    const info = this.storage.stat(path);
    return info?.isFile() && info.mtimeMs < this.options.cutoff ? [{ name, path, info }] : [];
  }
  files() {
    this.directory(this.options.destination);
    if (!this.directory(this.options.dir)) return [];
    return readdirSync9(this.options.dir).flatMap((name) => this.candidate(name));
  }
  collision(file) {
    if (this.storage.stat(join30(this.options.destination, file.name))) return true;
    return !this.options.dryRun && !this.storage.archive(file, this.options.destination);
  }
  run() {
    const result2 = { dryRun: this.options.dryRun, archived: [], skippedCollision: [] };
    for (const file of this.files()) (this.collision(file) ? result2.skippedCollision : result2.archived).push(file.name);
    return result2;
  }
};
function show(result2, ctx) {
  for (const name of result2.archived) ctx.out(`${result2.dryRun ? "would archive" : "archived"}: ${name}`);
  ctx.out(`legacy ${result2.dryRun ? "dry run" : "apply"}: archived: ${result2.archived.length}, skipped (collision): ${result2.skippedCollision.length}`);
}
function pruneLegacy(request2, storage) {
  const result2 = new LegacyArchive(settings(request2), storage).run();
  if (request2.opts.json) request2.ctx.out(JSON.stringify(result2));
  else show(result2, request2.ctx);
  return 0;
}

// src/lanes/registration.ts
import { lstatSync as lstatSync4, mkdirSync as mkdirSync10, readFileSync as readFileSync17, readdirSync as readdirSync12, renameSync as renameSync4, unlinkSync as unlinkSync3, writeFileSync as writeFileSync8 } from "node:fs";
import { randomUUID as randomUUID4 } from "node:crypto";
import { join as join33 } from "node:path";

// src/lanes/roster.ts
import { readFileSync as readFileSync16, readdirSync as readdirSync11, statSync as statSync8 } from "node:fs";
import { join as join32 } from "node:path";

// src/lanes/issue-register.ts
import { readFileSync as readFileSync15, readdirSync as readdirSync10 } from "node:fs";
import { join as join31 } from "node:path";
var RECENT_DAYS = 14;
var DAY_MS = 864e5;
var REPO_RE = /^(?!\.+\/)[A-Za-z0-9_.-]+\/(?!\.+$)[A-Za-z0-9_.-]+$/;
var issueKey = (repo, issue) => `${repo.toLowerCase()}#${issue}`;
var holding = (state) => state === "in-progress" || state === "in-review";
var short = (id) => id.slice(0, 12);
var inWindow = (ts, now, days) => ts !== void 0 && Date.parse(ts) >= now.getTime() - days * DAY_MS;
var windowDays = (days = RECENT_DAYS) => Math.max(1, Math.min(90, Number.isFinite(days) ? Math.trunc(days) : RECENT_DAYS));
function validIssueMatch(m) {
  if (m[1] && !REPO_RE.test(m[1])) return false;
  return Number.isSafeInteger(Number(m[2])) && Number(m[2]) > 0;
}
function parseIssue(text2) {
  const m = /^(?:([^/#]+\/[^/#]+)#|#?)(\d+)$/.exec(text2);
  if (!m || !validIssueMatch(m)) {
    throw new UsageError("issue must be N, #N or OWNER/REPO#N");
  }
  return { repo: m[1], number: Number(m[2]) };
}
function parseRegistry(text2) {
  return text2.split("\n").flatMap((line) => {
    try {
      const e = JSON.parse(line);
      return e && REPO_RE.test(e.repo) && typeof e.repo === "string" && Number.isInteger(e.issue) && e.issue > 0 && typeof e.ts === "string" && typeof e.sessionId === "string" ? [e] : [];
    } catch {
      return [];
    }
  });
}
function touchEvent(touch, ev) {
  if (ev.ts > touch.lastTs) touch.lastTs = ev.ts;
  if (ev.state) {
    touch.lastState = ev.state;
    touch.lastStateTs = ev.ts;
  }
  if (ev.source === "tool" && ev.note !== void 0) {
    touch.note = ev.note;
    touch.noteTs = ev.ts;
  }
  for (const field2 of ["cwd", "branch", "pr"]) if (ev[field2]) touch[field2] = ev[field2];
  if (ev.pid) touch.pid = ev.pid;
}
function foldRegistry(events) {
  const views = /* @__PURE__ */ new Map();
  for (const ev of events) {
    const key = issueKey(ev.repo, ev.issue);
    const view = views.get(key) ?? { key, repo: ev.repo, issue: ev.issue, state: "unknown", lastTs: ev.ts, sessions: [] };
    if (ev.state) view.state = ev.state;
    if (ev.branch) view.branch = ev.branch;
    if (ev.ts > view.lastTs) view.lastTs = ev.ts;
    const touch = view.sessions.find((s) => s.sessionId === ev.sessionId) ?? { sessionId: ev.sessionId, lastTs: ev.ts };
    if (!view.sessions.includes(touch)) view.sessions.push(touch);
    touchEvent(touch, ev);
    views.set(key, view);
  }
  return views;
}
function parseLeases(texts) {
  return texts.flatMap((text2) => {
    try {
      const l = JSON.parse(text2);
      return l && typeof l.sessionId === "string" && Number.isInteger(l.pid) && l.pid > 0 && typeof l.startedAt === "string" ? [l] : [];
    } catch {
      return [];
    }
  });
}
function newestLeases(leases2) {
  const newest = /* @__PURE__ */ new Map();
  for (const l of leases2) if (!newest.has(l.pid) || l.startedAt > newest.get(l.pid).startedAt) newest.set(l.pid, l);
  return [...newest.values()];
}
function leaseStatus(lease, current) {
  if (current !== void 0 && current !== lease.procStart) return void 0;
  return { status: current === void 0 ? "unknown" : "live", pid: lease.pid };
}
function sessionLiveness(leases2, isPidAlive, startTimeOf) {
  const out = /* @__PURE__ */ new Map();
  for (const lease of newestLeases(leases2)) {
    if (!lease.procStart || !isPidAlive(lease.pid)) continue;
    const status2 = leaseStatus(lease, startTimeOf(lease.pid));
    if (status2 && out.get(lease.sessionId)?.status !== "live") out.set(lease.sessionId, status2);
  }
  return out;
}
function deliveries(o) {
  const sessions = (o.views ?? foldRegistry(o.events)).get(o.key)?.sessions ?? [];
  const days = windowDays(o.days);
  return sessions.filter((s) => s.sessionId !== o.excludeSessionId && inWindow(s.lastTs, o.now, days) && (inWindow(s.lastStateTs, o.now, days) && ["in-review", "done"].includes(s.lastState) || inWindow(s.noteTs, o.now, days) && /(?<!\bnot )\bdelivered\b/i.test(s.note ?? "")));
}
function holderReason(view, o) {
  const holders = view.sessions.filter((s) => holding(s.lastState));
  const live = holders.find((s) => o.liveness.get(s.sessionId)?.status === "live");
  if (live) return `held by live session ${short(live.sessionId)} (${live.lastState}), branch ${live.branch ?? "-"}, ${age(live.lastTs, o.now)}`;
  const unknown = holders.find((s) => o.liveness.get(s.sessionId)?.status === "unknown");
  if (unknown) return `held by session ${short(unknown.sessionId)} (${unknown.lastState}), branch ${unknown.branch ?? "-"}, ${age(unknown.lastTs, o.now)}; liveness cannot be verified`;
}
function age(ts, now) {
  return `${Math.max(0, Math.floor((now.getTime() - Date.parse(ts)) / 6e4))}m ago`;
}
function recentReason(view, o) {
  const found = deliveries({ ...o, key: view.key });
  if (found.length) return `delivered or in review: ${found.map((s) => `${short(s.sessionId)} (${s.lastState ?? "unknown"}, branch ${s.branch ?? "-"}, ${age(s.lastStateTs ?? s.lastTs, o.now)})`).join(", ")}`;
  if (["in-progress", "blocked"].includes(view.state) && inWindow(view.lastTs, o.now, windowDays(o.days))) {
    const latest = [...view.sessions].sort((a, b) => b.lastTs.localeCompare(a.lastTs))[0];
    return `ended session ${short(latest.sessionId)} left ${view.state}, branch ${latest.branch ?? "-"}, ${age(view.lastTs, o.now)}; confirm with its owner before reassigning`;
  }
  if (view.state === "paused" && inWindow(view.lastTs, o.now, 1)) return `paused ${age(view.lastTs, o.now)} (under 24 h)`;
}
function ownershipOf(o) {
  if (!o.view) return { verdict: "FREE", reason: "no register entry" };
  const reason = holderReason(o.view, o) ?? recentReason(o.view, o);
  return reason ? { verdict: "OWNED", reason } : { verdict: "FREE", reason: "no live holder or recent delivery" };
}
function sourceFailure(error) {
  return { status: error.code === "ENOENT" ? "missing" : "error", count: 0, detail: error.message };
}
function readRegistry(path) {
  try {
    const text2 = readFileSync15(path, "utf8");
    const events = parseRegistry(text2);
    const skipped = text2.split("\n").filter((l) => l.trim()).length - events.length;
    return { events, source: { status: skipped && !events.length ? "error" : "ok", count: events.length, ...skipped ? { detail: `${skipped} invalid lines skipped` } : {} } };
  } catch (e) {
    return { events: [], source: sourceFailure(e) };
  }
}
function readLeases(path) {
  try {
    const names = readdirSync10(path).filter((n) => n.endsWith(".json"));
    const leases2 = [];
    let skipped = 0;
    for (const name of names) {
      try {
        const parsed = parseLeases([readFileSync15(join31(path, name), "utf8")]);
        leases2.push(...parsed);
        if (!parsed.length) skipped++;
      } catch {
        skipped++;
      }
    }
    return { leases: leases2, source: { status: skipped ? "error" : "ok", count: leases2.length, ...skipped ? { detail: `${skipped} invalid or unreadable leases skipped` } : {} } };
  } catch (e) {
    return { leases: [], source: sourceFailure(e) };
  }
}
async function probeLeases(leases2, ctx) {
  const alive3 = /* @__PURE__ */ new Set();
  const starts = /* @__PURE__ */ new Map();
  await probeInBatches([...new Set(leases2.map((l) => l.pid))], async (pid) => {
    try {
      const result2 = await ctx.run("ps", ["-p", String(pid)], { timeoutMs: 2e3 });
      if (result2.code === 1 && !result2.timedOut) return;
      alive3.add(pid);
      if (result2.code !== 0 || result2.timedOut) return;
      const start2 = await ctx.run("ps", ["-o", "lstart=", "-p", String(pid)], { timeoutMs: 2e3 });
      const value = start2.stdout.trim().replace(/\s+/g, " ");
      if (start2.code === 0 && !start2.timedOut && value) starts.set(pid, value);
    } catch {
      alive3.add(pid);
    }
  });
  return sessionLiveness(leases2, (pid) => alive3.has(pid), (pid) => starts.get(pid));
}
async function readIssueRegister(ctx) {
  const dir = join31(ctx.piAgentDir, "issue-work");
  const registry3 = readRegistry(join31(dir, "registry.jsonl"));
  const { leases: leases2, source } = readLeases(join31(dir, "sessions"));
  for (const lease of leases2) if (lease.cwd) {
    try {
      lease.cwd = ctx.realpath(lease.cwd);
    } catch {
    }
  }
  return { events: registry3.events, leases: leases2, liveness: await probeLeases(leases2, ctx), sources: { registry: registry3.source, leases: source } };
}

// src/lanes/roster.ts
var HEARTBEAT_STALE_MIN = 15;
var heldClaims = /* @__PURE__ */ Symbol("held claims");
var attributedProcess = /* @__PURE__ */ Symbol("attributed process");
function readJsonDir(dir, valid) {
  try {
    const names = readdirSync11(dir).filter((n) => n.endsWith(".json"));
    const values = [];
    let skipped = 0;
    for (const name of names) {
      try {
        const value = JSON.parse(readFileSync16(join32(dir, name), "utf8"));
        if (valid(value)) values.push(value);
        else skipped++;
      } catch {
        skipped++;
      }
    }
    return { values, source: { status: skipped ? "error" : "ok", count: values.length, ...skipped ? { detail: `${skipped} invalid or unreadable files skipped` } : {} } };
  } catch (e) {
    return { values: [], source: sourceFailure(e) };
  }
}
function readStatuses(dir) {
  const values = /* @__PURE__ */ new Map();
  try {
    const names = readdirSync11(dir).filter((n) => n.endsWith(".status"));
    let skipped = 0;
    for (const name of names) {
      try {
        values.set(name.slice(0, -7), readFileSync16(join32(dir, name), "utf8").split(/\r?\n/)[0]);
      } catch {
        skipped++;
      }
    }
    return { values, source: { status: skipped ? "error" : "ok", count: values.size, ...skipped ? { detail: `${skipped} unreadable status files` } : {} } };
  } catch (e) {
    return { values, source: sourceFailure(e) };
  }
}
async function readMessages(c, root, ctx) {
  try {
    statSync8(expand(c.messages.dir, c, root, ctx.home));
    const values = await backendFor(c, ctx, root).list();
    return { values, source: { status: "ok", count: values.length } };
  } catch (e) {
    return { values: [], source: sourceFailure(e) };
  }
}
function canonical(path, ctx) {
  try {
    return ctx.realpath(path);
  } catch {
    return path;
  }
}
function rosterSeeds(c, root, ctx) {
  return [
    { id: c.coordinator.id, cwd: canonical(expand(c.coordinator.cwd, c, root, ctx.home), ctx), role: "coordinator" },
    ...c.lanes.map((l) => ({ ...l, cwd: canonical(laneDir(l, c, root, ctx), ctx), retired: Boolean(l.retired || l.closed) }))
  ];
}
async function readRoster(c, root, ctx, register2) {
  const data = register2 ?? await readIssueRegister(ctx);
  const processes = await runningPiChecked(ctx);
  const registrations = readRegistrations(root, registrationCutoff(c, ctx.now()));
  const checkedRegistrations = checkRegistrations(registrations.values, processes, ctx);
  const parents = await registrationParents(checkedRegistrations, ctx);
  const orch = join32(ctx.home, ".pi/orch");
  const heartbeats = readJsonDir(join32(orch, "heartbeats"), (v) => v && Number.isInteger(v.pid) && typeof v.at === "string" && Number.isFinite(Date.parse(v.at)));
  const sessions = readJsonDir(join32(orch, "sessions"), (v) => v && Number.isInteger(v.pid) && (v.id === void 0 || typeof v.id === "string"));
  const assignments = readJsonDir(join32(orch, "assignments"), (v) => v && typeof v === "object");
  const statusDir = ctx.env.LANE_STATUS_DIR || (c.messages.dir ? join32(expand(c.messages.dir, c, root, ctx.home), "status") : join32(ctx.piAgentDir, "lane-status"));
  const statuses = readStatuses(statusDir);
  const messages2 = await readMessages(c, root, ctx);
  const lanes = rosterSeeds(c, root, ctx);
  const idle2 = /* @__PURE__ */ new Map();
  for (const cwd of /* @__PURE__ */ new Set([...lanes.map((l) => l.cwd), ...livePiProcesses(processes.procs, data).map((p) => p.cwd)])) idle2.set(cwd, idleMinutes(cwd, ctx, { mainOnly: true }) ?? null);
  return {
    lanes,
    processes,
    registrations: checkedRegistrations,
    registrationParents: parents,
    register: data,
    heartbeats: heartbeats.values,
    sessions: sessions.values,
    statuses: statuses.values,
    messages: messages2.values,
    idle: idle2,
    broadcast: c.messages.broadcast,
    sources: {
      lanes: { status: "ok", count: lanes.length },
      processes: { status: processes.ok ? "ok" : "error", count: processes.procs.length, ...!processes.ok ? { detail: "process discovery unavailable or incomplete" } : {} },
      ...data.sources,
      registrations: registrations.source,
      heartbeats: heartbeats.source,
      sessions: sessions.source,
      assignments: assignments.source,
      "status-files": statuses.source,
      messages: messages2.source
    }
  };
}
function sessionsForRow(row) {
  return row[attributedProcess]?.sessions ?? [];
}
function emptyRow(lane, identity2) {
  return {
    lane,
    identity: identity2,
    repo: null,
    worktree: null,
    branch: null,
    issue: null,
    state: "unknown",
    idleMinutes: null,
    contextUse: null,
    pid: null,
    sessionId: null,
    lastInbound: null,
    lastOutbound: null,
    evidence: [],
    notes: []
  };
}
function fresh2(h, now) {
  return Boolean(h && Date.parse(h.at) >= now.getTime() - HEARTBEAT_STALE_MIN * 6e4);
}
function attributionIdentity(attribution) {
  switch (attribution.source) {
    case "seed":
      return "registered";
    case "orch":
      return "orch";
    case "unregistered":
      return "unregistered";
    default:
      return "launched";
  }
}
function registrationRows(rows, input, attributions) {
  for (const record2 of input.registrations ?? []) {
    let row = rows.find((row2) => row2.lane === record2.id);
    if (!row) {
      row = { ...emptyRow(record2.id, "launched"), worktree: record2.cwd };
      rows.push(row);
    }
    if (!record2.alive || row[attributedProcess]) continue;
    if ([...attributions.values()].filter((value) => value.process.cwd === record2.cwd).length > 1) row.notes.push("ambiguous cwd");
  }
}
function processRows(input, attributions) {
  const seeds = input.lanes.map((l) => ({ ...emptyRow(l.id, "registered"), repo: l.repo ?? null, worktree: l.cwd, branch: l.branch ?? null, evidence: ["lanes.json"] }));
  const rows = [...seeds];
  for (const attribution of attributions.values()) {
    let row = seeds.find((row2) => row2.lane === attribution.identity && row2.pid === null);
    if (!row) {
      row = emptyRow(attribution.identity, attributionIdentity(attribution));
      rows.push(row);
    }
    row[attributedProcess] = attribution;
    row.pid = attribution.process.pid;
    row.sessionId = attribution.sessionId;
    row.worktree = attribution.process.cwd || row.worktree;
    if (attribution.orch) row.evidence.push("orch-session");
    if (attribution.source === "unregistered") row.notes.push("identity unavailable: unregistered");
  }
  registrationRows(rows, input, attributions);
  return rows;
}
function indexRosterRegistry(events) {
  const views = foldRegistry(events);
  const latest = /* @__PURE__ */ new Map();
  const held = /* @__PURE__ */ new Map();
  events.forEach((event, order2) => {
    const previous = latest.get(event.sessionId);
    if (!previous || event.ts > previous.event.ts) latest.set(event.sessionId, { event, order: order2 });
  });
  let order = 0;
  for (const view of views.values()) for (const touch of view.sessions) {
    if (!holding(touch.lastState)) continue;
    const claims = held.get(touch.sessionId) ?? [];
    claims.push({ issue: { repo: view.repo, number: view.issue, state: touch.lastState, holder: true }, ts: touch.lastTs, order: order++ });
    held.set(touch.sessionId, claims);
  }
  return { views, latest, held };
}
function joinIssue(row, sessions, input, registry3) {
  const latest = sessions.flatMap((id) => registry3.latest.get(id) ?? []).sort((a, b) => b.event.ts.localeCompare(a.event.ts) || a.order - b.order)[0]?.event;
  const claims = sessions.flatMap((id) => registry3.held.get(id) ?? []).sort((a, b) => b.ts.localeCompare(a.ts) || a.order - b.order);
  row[heldClaims] = claims.map((c) => c.issue);
  if (claims.length) row.issue = claims[0].issue;
  else if (latest) {
    const touch = registry3.views.get(issueKey(latest.repo, latest.issue))?.sessions.find((s) => s.sessionId === latest.sessionId);
    row.issue = { repo: latest.repo, number: latest.issue, state: touch?.lastState ?? "unknown", holder: false };
  } else {
    const seed = input.lanes.find((l) => l.id === row.lane);
    if (seed?.repo && seed.issue) row.issue = { repo: seed.repo, number: seed.issue, state: "unknown", holder: false };
  }
  if (latest) {
    row.evidence.push("registry");
    row.repo ??= latest.repo;
    row.branch ??= latest.branch ?? null;
  }
}
function rowSessions(row) {
  const sessions = sessionsForRow(row);
  if (sessions.length) row.evidence.push("lease");
  return sessions;
}
function heartbeatEvidence(row, h, now) {
  const current = fresh2(h, now);
  if (h) {
    if (current) row.evidence.push("heartbeat(fresh)");
    else row.notes.push("heartbeat stale");
  }
  return current;
}
function suppressedState(line, row, now) {
  const status2 = parseStatus(line);
  const expired = status2.until !== void 0 && !(status2.until > now.getTime());
  if (expired) row.notes.push("status expired");
  if (row.issue?.state === "blocked") return "blocked";
  if (!suppressed(line, now)) return void 0;
  if (status2.kind === "barred-by") return "blocked";
  if (!expired) return "waiting";
}
function activeState(row, line, h, now) {
  const held = suppressedState(line, row, now);
  if (held) return held;
  if (parseStatus(line).kind === "working") return "working";
  if (fresh2(h, now)) {
    if (h?.state === "working") return "working";
  } else row.notes.push("no heartbeat");
  return "idle";
}
function discoveryUnknown(row, input, heartbeatFresh) {
  if (input.processes.ok || heartbeatFresh || row.evidence.includes("lease")) return false;
  row.notes.push("processes unavailable");
  return true;
}
function stateOf(row, input, now) {
  const seed = input.lanes.find((l) => l.id === row.lane);
  const line = input.statuses.get(row.lane);
  if (line) row.evidence.push("status-file");
  const h = row[attributedProcess]?.heartbeat;
  const heartbeatFresh = heartbeatEvidence(row, h, now);
  if (seed?.retired || parseStatus(line).kind === "closed") return "retired";
  const registered = row.evidence.includes("registration");
  const live = row.pid !== null || row.evidence.includes("lease") || heartbeatFresh || registered;
  const ended = registrationState(row, input);
  if (!live && ended) return ended;
  if (!registered && discoveryUnknown(row, input, heartbeatFresh)) return "unknown";
  if (!live) return seed ? "stopped" : "unknown";
  return activeState(row, line, h, now);
}
var messageOrder = (a, b) => b.at.getTime() - a.at.getTime() || b.name.localeCompare(a.name);
function indexMessage(index, key, message) {
  const latest = index.get(key) ?? [];
  const sameSender = latest.findIndex((m) => m.from === message.from);
  if (sameSender >= 0) {
    if (messageOrder(message, latest[sameSender]) >= 0) return;
    latest.splice(sameSender, 1);
  }
  latest.push(message);
  latest.sort(messageOrder);
  index.set(key, latest.slice(0, 2));
}
function messageEndpoints(to) {
  const parts = to.split("-");
  const endpoints2 = /* @__PURE__ */ new Set([to]);
  for (let start2 = 0; start2 < parts.length; start2++) for (let end = start2 + 1; end <= parts.length; end++) {
    endpoints2.add(parts.slice(start2, end).join("-"));
  }
  return endpoints2;
}
function indexMessages(messages2, now) {
  const index = { inbound: /* @__PURE__ */ new Map(), outbound: /* @__PURE__ */ new Map(), identities: /* @__PURE__ */ new Set() };
  for (const message of messages2) {
    indexMessage(index.outbound, message.from, message);
    for (const to of message.to) for (const endpoint of messageEndpoints(to)) indexMessage(index.inbound, endpoint, message);
    if (message.at.getTime() >= now.getTime() - 14 * 864e5) {
      for (const id of [message.from, ...message.to]) index.identities.add(id);
    }
  }
  return index;
}
function lastMessage(messages2, now) {
  const last = messages2.sort(messageOrder)[0];
  return last ? { name: last.name, ageMin: Math.max(0, Math.floor((now.getTime() - last.at.getTime()) / 6e4)) } : null;
}
function joinMessages(row, input, now, index) {
  const group = input.lanes.find((l) => l.id === row.lane)?.group;
  const recipients = [row.lane, "ALL", input.broadcast, ...group ? [group] : []];
  row.lastInbound = lastMessage(recipients.flatMap((id) => (index.inbound.get(id) ?? []).filter((m) => m.from !== row.lane)), now);
  row.lastOutbound = lastMessage([...index.outbound.get(row.lane) ?? []], now);
  if (row.lastInbound || row.lastOutbound) row.evidence.push("messages");
}
function messageRows(rows, input, index) {
  const reserved = /* @__PURE__ */ new Set(["", "ALL", "BCAST", input.broadcast, ...input.lanes.flatMap((l) => l.group ? [l.group] : [])]);
  const known = new Set(rows.map((r) => r.lane));
  for (const id of index.identities) if (!reserved.has(id) && !known.has(id)) {
    const row = emptyRow(id, "message-only");
    row.notes.push("identity known only from messages");
    rows.push(row);
    known.add(id);
  }
}
function buildRoster(input, now, registry3 = indexRosterRegistry(input.register.events)) {
  const messages2 = indexMessages(input.messages, now);
  const attributions = attributeProcesses(input);
  const rows = processRows(input, attributions);
  messageRows(rows, input, messages2);
  for (const row of rows) {
    joinRegistration(row, input);
    if (row.pid !== null) row.evidence.push("process");
    const sessions = rowSessions(row);
    joinIssue(row, sessions, input, registry3);
    row.idleMinutes = input.idle.get(row.worktree ?? "") ?? null;
    row.state = stateOf(row, input, now);
    joinMessages(row, input, now, messages2);
  }
  return { rows: rows.sort((a, b) => a.lane.localeCompare(b.lane)), sources: input.sources };
}
function repoMatches(repo, filter) {
  const value = repo?.toLowerCase();
  const target = filter.toLowerCase();
  return value === target || !target.includes("/") && value?.split("/").at(-1) === target;
}
function issueMatches(issue, selection) {
  return issue?.number === selection.number && (!selection.repo || repoMatches(issue.repo, selection.repo));
}
function filterRows(rows, selection) {
  return rows.flatMap((row) => {
    if (selection.issue) {
      const issue = [...row[heldClaims] ?? [], ...row.issue ? [row.issue] : []].find((i) => issueMatches(i, selection.issue));
      if (!issue) return [];
      row = { ...row, issue, repo: issue.repo };
    }
    return !selection.repo || repoMatches(row.repo, selection.repo) ? [row] : [];
  });
}
function ownershipUnavailable(input) {
  if ([input.register.sources.registry, input.register.sources.leases].some((s) => s.status === "error")) {
    return { target: null, rule: "unverified", reason: "ownership unavailable; verify before assigning" };
  }
}
function liveOwner(rows, sessionIds) {
  return rows.find((r) => r.identity !== "unregistered" && !["retired", "stopped", "unknown"].includes(r.state) && sessionsForRow(r).some((id) => sessionIds.includes(id)));
}
function viewSuggestion(view, rows, context, unique) {
  const { input, now, registry: registry3 } = context;
  const holders = view.sessions.filter((s) => holding(s.lastState));
  if (holders.some((s) => input.register.liveness.get(s.sessionId)?.status === "unknown")) return { target: null, rule: "unverified", reason: "holder liveness unknown; verify before assigning" };
  const live = holders.filter((s) => input.register.liveness.get(s.sessionId)?.status === "live");
  const owner = liveOwner(rows, live.map((s) => s.sessionId));
  if (live.length) {
    if (owner && live.length === 1 && unique) return { target: owner.lane, rule: "issue-owner", reason: "live issue holder" };
    return { target: null, rule: "unverified", reason: "holder has no unique matched lane; verify before assigning" };
  }
  const delivered = deliveries({ ...input.register, views: registry3.views, key: view.key, now });
  if (delivered.length) return { target: null, rule: "delivered", reason: `${delivered.map((s) => short(s.sessionId)).join(", ")}: do not assign; verify` };
  const ownership = ownershipOf({ ...input.register, views: registry3.views, view, now });
  if (ownership.verdict === "OWNED") return { target: null, rule: "unverified", reason: ownership.reason };
}
function issueSuggestion(rows, context) {
  const { selection, registry: registry3 } = context;
  if (!selection.issue) return void 0;
  const views = [...registry3.views.values()].filter((v) => v.issue === selection.issue.number && (!selection.issue.repo || repoMatches(v.repo, selection.issue.repo)) && (!selection.repo || repoMatches(v.repo, selection.repo)));
  for (const view of views) {
    const suggestion = viewSuggestion(view, rows, context, views.length === 1);
    if (suggestion) return suggestion;
  }
}
function suggestTarget(rows, input, selection, now) {
  const unavailable = ownershipUnavailable(input);
  if (unavailable) return unavailable;
  const registry3 = input.registry ?? indexRosterRegistry(input.register.events);
  const issue = issueSuggestion(rows, { input, selection, now, registry: registry3 });
  if (issue) return issue;
  const repo = selection.repo || selection.issue?.repo;
  const candidates = rows.filter((r) => repo && repoMatches(r.repo, repo) && r.state === "idle" && r[attributedProcess] !== void 0 && !r.issue?.holder && r.identity !== "unregistered");
  const roleRank = (r) => input.lanes.find((l) => l.id === r.lane)?.role === "repo-orch" ? 1 : 0;
  candidates.sort((a, b) => roleRank(a) - roleRank(b) || (b.idleMinutes ?? -1) - (a.idleMinutes ?? -1) || a.lane.localeCompare(b.lane));
  return candidates.length ? { target: candidates[0].lane, rule: "idle-in-repo", reason: "longest idle lane in repository (ties by lane id; workers before repo orchestrator)" } : { target: null, rule: "start-lane", reason: `no live lane for ${repo ?? "matching repositories"}` };
}

// src/lanes/registration.ts
var registrationDir = (root) => join33(root, ".state/roster");
function registrationPath(root, id) {
  if (!validId(id)) throw new Error("invalid registration id");
  return join33(registrationDir(root), `${id}.json`);
}
function writeRegistration(root, record2) {
  const path = registrationPath(root, record2.id);
  const dir = registrationDir(root);
  mkdirSync10(dir, { recursive: true });
  const tmp = join33(dir, `.${record2.id}-${randomUUID4()}.tmp`);
  writeFileSync8(tmp, `${JSON.stringify(record2)}
`, { flag: "wx" });
  renameSync4(tmp, path);
}
function retireRegistration(root, id, at) {
  const record2 = JSON.parse(readFileSync17(registrationPath(root, id), "utf8"));
  writeRegistration(root, { ...record2, retiredAt: at });
}
async function registerSession(root, input, ctx) {
  if (!validId(input.id)) throw new UsageError("invalid registration id");
  const existing = readRegistrations(root).values.find((record2) => record2.id === input.id);
  if (existing && await sameLiveOwner(existing, input, ctx)) return;
  writeRegistration(root, { ...input, startedAt: ctx.now().toISOString() });
}
async function sameLiveOwner(existing, input, ctx) {
  const [checked] = checkRegistrations([existing], await runningPiChecked(ctx), ctx);
  if (!checked.alive) return false;
  if (existing.pid !== input.pid) throw new Error(`${input.id} already registered to pid ${existing.pid} (${existing.cwd})`);
  return true;
}
function unregisterSession(root, id, ctx) {
  if (!validId(id)) throw new UsageError("invalid registration id");
  let record2;
  try {
    record2 = JSON.parse(readFileSync17(registrationPath(root, id), "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") throw new Error(`${id} not registered`);
    throw e;
  }
  if (!record2.retiredAt) retireRegistration(root, id, ctx.now().toISOString());
}
function parseableAt(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}
function validRegistration(value) {
  if (!value || typeof value.id !== "string" || typeof value.cwd !== "string") return false;
  if (!Number.isInteger(value.pid) || value.pid <= 0 || !parseableAt(value.startedAt)) return false;
  return value.retiredAt === void 0 || parseableAt(value.retiredAt);
}
function registrationCutoff(c, now) {
  return now.getTime() - (c.messages.retention?.maxAgeDays ?? 14) * 864e5;
}
function expiredRegistration(record2, cutoff) {
  return record2.retiredAt !== void 0 && Date.parse(record2.retiredAt) < cutoff;
}
function readRegistrations(root, cutoff = -Infinity) {
  const result2 = readJsonDir(registrationDir(root), validRegistration);
  result2.values = result2.values.filter((record2) => !expiredRegistration(record2, cutoff));
  result2.source.count = result2.values.length;
  return result2;
}
function registrationFiles(root) {
  try {
    for (const dir of [join33(root, ".state"), registrationDir(root)]) {
      const info = lstatSync4(dir);
      if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`not a regular directory: ${dir}`);
    }
    return readdirSync12(registrationDir(root)).filter((name) => !name.startsWith(".") && name.endsWith(".json")).map((name) => join33(registrationDir(root), name));
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
}
function expiredRegistrationFile(path, cutoff) {
  try {
    if (!lstatSync4(path).isFile()) return false;
    const record2 = JSON.parse(readFileSync17(path, "utf8"));
    return validRegistration(record2) && expiredRegistration(record2, cutoff);
  } catch {
    return false;
  }
}
function pruneRegistrations(root, cutoff, dryRun = false) {
  for (const path of registrationFiles(root)) if (expiredRegistrationFile(path, cutoff) && !dryRun) unlinkSync3(path);
}
function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}
function checkRegistrations(records, processes, ctx) {
  const cwds = new Set(processes.procs.map((p) => p.cwd));
  return records.map((record2) => {
    let cwd = record2.cwd;
    try {
      cwd = ctx.realpath(cwd);
    } catch {
    }
    const alive3 = !record2.retiredAt && (ctx.pidAlive ?? pidAlive)(record2.pid) && (cwds.has(cwd) || !processes.ok);
    return { ...record2, cwd, alive: Boolean(alive3) };
  });
}
async function registrationParents(records, ctx) {
  if (!records.some((record2) => record2.alive)) return void 0;
  try {
    const result2 = await ctx.run("ps", ["-A", "-o", "pid=,ppid="], { timeoutMs: 1e4 });
    if (result2.code !== 0 || result2.timedOut) return void 0;
    const parents = /* @__PURE__ */ new Map();
    for (const line of result2.stdout.split("\n")) {
      const match = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
      if (match) parents.set(Number(match[1]), Number(match[2]));
    }
    return result2.stdout.trim() && !parents.size ? void 0 : parents;
  } catch {
    return void 0;
  }
}
function verifiedLeasePid(lease, data) {
  const live = data.liveness.get(lease.sessionId);
  return live?.status === "live" && live.pid === lease.pid;
}
function verifiedPidSessions(pids, data) {
  return [...new Set(data.leases.filter((lease) => verifiedLeasePid(lease, data) && pids.includes(lease.pid)).map((lease) => lease.sessionId))];
}
function livePiProcesses(procs, register2) {
  const found = new Map(procs.map((process2) => [process2.pid, process2]));
  for (const lease of register2.leases) {
    if (!verifiedLeasePid(lease, register2) || found.has(lease.pid)) continue;
    found.set(lease.pid, { pid: lease.pid, cwd: lease.cwd ?? "" });
  }
  return [...found.values()];
}
function latestHeartbeat(process2, input) {
  return input.heartbeats.filter((heartbeat) => heartbeat.pid === process2.pid).sort((a, b) => b.at.localeCompare(a.at))[0];
}
function attributeExactPids(build) {
  for (const process2 of build.processes) {
    const record2 = build.records.find((record3) => record3.pid === process2.pid);
    if (record2) build.identities.set(process2.pid, { identity: record2.id, source: "registration-pid" });
  }
}
function wrapperAncestor(process2, wrappers, parents) {
  const visited = /* @__PURE__ */ new Set();
  let pid = process2.pid;
  for (let hops = 0; hops < 64; hops++) {
    if (visited.has(pid)) return void 0;
    visited.add(pid);
    const parent = parents.get(pid);
    if (parent === void 0) return void 0;
    const record2 = wrappers.get(parent);
    if (record2) return record2;
    pid = parent;
  }
  return void 0;
}
function wrapperRecords(build) {
  const piPids2 = new Set(build.processes.map((process2) => process2.pid));
  return build.records.filter((record2) => !piPids2.has(record2.pid));
}
function attributeDescendants(build) {
  const parents = build.input.registrationParents;
  if (!parents) return;
  const wrappers = new Map(wrapperRecords(build).map((record2) => [record2.pid, record2]));
  for (const process2 of build.processes) {
    if (build.identities.has(process2.pid)) continue;
    const record2 = wrapperAncestor(process2, wrappers, parents);
    if (record2) build.identities.set(process2.pid, { identity: record2.id, source: "registration-descendant" });
  }
}
function attributeOrch(build) {
  for (const process2 of build.processes) {
    if (build.identities.has(process2.pid)) continue;
    const session = build.input.sessions.find((session2) => session2.pid === process2.pid);
    const id = session?.id || latestHeartbeat(process2, build.input)?.id;
    if (id) build.identities.set(process2.pid, { identity: id, source: "orch" });
  }
}
function attributeSeeds(build) {
  const used = new Set([...build.identities.values()].map((attribution) => attribution.identity));
  for (const process2 of build.processes) {
    if (build.identities.has(process2.pid)) continue;
    const seed = build.input.lanes.find((seed2) => seed2.cwd && seed2.cwd === process2.cwd);
    if (!seed || used.has(seed.id)) continue;
    build.identities.set(process2.pid, { identity: seed.id, source: "seed" });
    used.add(seed.id);
  }
}
function attributeFallback(build) {
  if (build.input.registrationParents !== void 0) return;
  for (const record2 of wrapperRecords(build)) {
    if ([...build.identities.values()].some((attribution) => attribution.identity === record2.id)) continue;
    const candidates = build.processes.filter((process2) => !build.identities.has(process2.pid) && process2.cwd === record2.cwd);
    if (candidates.length !== 1) continue;
    build.identities.set(candidates[0].pid, { identity: record2.id, source: "registration-cwd" });
  }
}
function processAttribution(process2, build) {
  const attribution = build.identities.get(process2.pid) ?? { identity: `unregistered-p${process2.pid}`, source: "unregistered" };
  const sessions = verifiedPidSessions([process2.pid], build.input.register);
  const orch = build.input.sessions.find((session) => session.pid === process2.pid);
  const heartbeat = latestHeartbeat(process2, build.input);
  return { ...attribution, process: process2, sessions, sessionId: sessions[0] || orch?.sessionId || heartbeat?.sessionId || null, orch, heartbeat };
}
function attributeProcesses(input) {
  const build = {
    input,
    processes: livePiProcesses(input.processes.procs, input.register),
    records: (input.registrations ?? []).filter((record2) => record2.alive && !record2.retiredAt),
    identities: /* @__PURE__ */ new Map()
  };
  attributeExactPids(build);
  attributeDescendants(build);
  attributeOrch(build);
  attributeSeeds(build);
  attributeFallback(build);
  return new Map(build.processes.map((process2) => [process2.pid, processAttribution(process2, build)]));
}
function joinRegistration(row, input) {
  const record2 = input.registrations?.find((r) => r.id === row.lane);
  if (!record2) return;
  row.worktree ??= record2.cwd;
  if (record2.alive) row.evidence.push("registration");
  else row.notes.push(record2.retiredAt ? `session ended ${record2.retiredAt}` : "registration stale (no exit recorded)");
}
function registrationState(row, input) {
  if (row.pid !== null || row.evidence.includes("lease") || row.evidence.includes("heartbeat(fresh)")) return void 0;
  const record2 = input.registrations?.find((r) => r.id === row.lane);
  if (!record2 || record2.alive) return void 0;
  return record2.retiredAt && !input.lanes.some((l) => l.id === row.lane) ? "retired" : "stopped";
}

// src/lanes/retention.ts
var DAY = 864e5;
function stat(path) {
  try {
    return lstatSync5(path);
  } catch (e) {
    if (e.code === "ENOENT") return void 0;
    throw e;
  }
}
function messages(dir) {
  const info = stat(dir);
  if (!info) return [];
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`not a regular directory: ${dir}`);
  return readdirSync13(dir).flatMap((name) => {
    const parsed = parseMessageName(name);
    if (!parsed || name.startsWith(".")) return [];
    const path = join34(dir, name);
    const info2 = stat(path);
    return info2?.isFile() ? [{ name, path, info: info2, ...parsed, at: info2.mtime }] : [];
  });
}
function unread(m, c, dir) {
  const broadcast = addressed2(m, "ALL") || addressed2(m, c.messages.broadcast);
  return [{ id: c.coordinator.id, group: null }, ...c.lanes].some(({ id, group }) => {
    if (!broadcast && ![id, ...group ? [group] : []].some((recipient2) => addressed2(m, recipient2))) return false;
    const marker = stat(join34(dir, `${id}-inbox.marker`));
    return marker?.isFile() === true && marker.mtimeMs < m.info.mtimeMs;
  });
}
function archive2(m, dir) {
  mkdirSync11(dir, { recursive: true });
  const target = join34(dir, m.name);
  try {
    closeSync2(openSync2(target, "wx"));
  } catch (e) {
    if (e.code === "EEXIST") return false;
    throw e;
  }
  try {
    try {
      renameSync5(m.path, target);
    } catch (e) {
      if (e.code !== "EXDEV") throw e;
      copyFileSync2(m.path, target);
      utimesSync(target, m.info.atime, m.info.mtime);
      unlinkSync4(m.path);
    }
  } catch (e) {
    unlinkSync4(target);
    throw e;
  }
  return true;
}
function prune(c, root, ctx, dryRun = false) {
  const counts = { archived: 0, deleted: 0, skippedUnread: 0, skippedCollision: 0, kept: 0, archiveExpired: 0 };
  const dir = expand(c.messages.dir, c, root, ctx.home);
  pruneRegistrations(root, registrationCutoff(c, ctx.now()), dryRun);
  const r = c.messages.retention;
  if (!r || r.mode === "keep" && r.archiveMaxAgeDays === null) {
    counts.kept = messages(dir).length;
    return counts;
  }
  const destination = archiveDir(c, root, ctx.home);
  const destinationInfo = stat(destination);
  if (destinationInfo && (!destinationInfo.isDirectory() || destinationInfo.isSymbolicLink())) throw new Error(`not a regular directory: ${destination}`);
  const now = ctx.now().getTime();
  if (r.archiveMaxAgeDays !== null) {
    for (const m of messages(destination)) {
      if (m.info.mtimeMs >= now - r.archiveMaxAgeDays * DAY) continue;
      if (!dryRun) unlinkSync4(m.path);
      counts.archiveExpired++;
    }
  }
  for (const m of messages(dir)) {
    if (r.mode === "keep" || m.info.mtimeMs >= now - r.maxAgeDays * DAY) {
      counts.kept++;
      continue;
    }
    if (r.keepUnread && unread(m, c, dir)) {
      counts.skippedUnread++;
      continue;
    }
    if (r.mode === "delete") {
      if (!dryRun) unlinkSync4(m.path);
      counts.deleted++;
      continue;
    }
    const target = stat(join34(destination, m.name));
    const expired = target?.isFile() && r.archiveMaxAgeDays !== null && target.mtimeMs < now - r.archiveMaxAgeDays * DAY;
    if (target && !(dryRun && expired) || !dryRun && !archive2(m, destination)) {
      counts.skippedCollision++;
      continue;
    }
    counts.archived++;
  }
  return counts;
}
function messagesPrune(opts, c, root, ctx) {
  if (opts.legacy) return pruneLegacy({ opts, config: c, root, ctx }, { stat, archive: archive2 });
  if (opts.apply || opts["legacy-age"]) throw new UsageError("--apply and --legacy-age require --legacy");
  const counts = prune(c, root, ctx, opts["dry-run"] === "true");
  ctx.out(opts.json === "true" ? JSON.stringify(counts) : `archived: ${counts.archived}, deleted: ${counts.deleted}, skipped (unread): ${counts.skippedUnread}, skipped (collision): ${counts.skippedCollision}, kept: ${counts.kept}, archive-expired: ${counts.archiveExpired}`);
  return 0;
}

// src/lanes/commands/start.ts
async function start(id, opts, c, root, ctx) {
  rejectRetired(id, c);
  const { coordinator, lane, cwd } = laneTarget(id, c, root, ctx);
  const prompt = expand(coordinator ? c.coordinator.prompt : lane.prompt, c, root, ctx.home);
  if (!existsSync11(cwd) || !statSync9(cwd).isDirectory()) throw new Error(`cwd not found: ${cwd}`);
  if (!existsSync11(prompt) || !statSync9(prompt).isFile()) throw new Error(`prompt not found: ${prompt}`);
  const duplicate = (await runningPi(ctx)).find((p) => p.cwd === ctx.realpath(cwd));
  if (duplicate) throw new Error(`already running in ${cwd} (pid ${duplicate.pid}); not starting a second session`);
  if (!coordinator || !c.launch.preapproveMcp) await preapprove(ctx, cwd, c.launch.preapproveMcp);
  const requestedBackend = opts.terminal || c.terminal.backend;
  const backend = detectBackend(requestedBackend, ctx);
  let wrapper = ctx.which(c.launch.wrapper);
  if (!wrapper) {
    wrapper = ctx.which("pi");
    if (wrapper) ctx.err("pi-session not found; starting pi directly (no relaunch after a context handoff)");
    else if (backend === "print") {
      wrapper = c.launch.wrapper;
      ctx.err(`${c.launch.wrapper} and pi not found; printing the command only`);
    } else throw new Error("pi not found");
  }
  if (c.messages.retention?.auto) {
    try {
      prune(c, root, ctx);
    } catch (e) {
      ctx.err(`warning: message prune failed: ${e.message.replace(/\s+/g, " ")}`);
    }
  }
  const command = launchCommand(c, root, cwd, coordinator ? c.coordinator.id : id, prompt, wrapper, expand(c.messages.dir, c, root, ctx.home), ctx.launcher, opts);
  if (backend === "print" && requestedBackend !== "print") {
    ctx.err(`Terminal backend ${requestedBackend}: no supported backend available; nothing was launched. Run the printed command manually.`);
    ctx.out(command);
    return 1;
  }
  return terminalBackend(backend).start(ctx, { id: coordinator ? c.coordinator.id : id, cwd, command });
}
function rejectRetired(id, c) {
  if (c.lanes.find((l) => l.id === id)?.retired) throw new Error(`lane ${id} is retired; add a fresh lane instead`);
}

// src/lanes/commands/run.ts
import { spawn as spawn2 } from "node:child_process";
import { constants as constants2 } from "node:os";
import { existsSync as existsSync13, statSync as statSync10 } from "node:fs";
import { join as join37 } from "node:path";

// src/lanes/admission.ts
import { lstatSync as lstatSync6, mkdirSync as mkdirSync12, readFileSync as readFileSync18, readdirSync as readdirSync14, renameSync as renameSync6, rmdirSync, unlinkSync as unlinkSync5, writeFileSync as writeFileSync9 } from "node:fs";
import { basename as basename5, join as join35 } from "node:path";
import { randomUUID as randomUUID5 } from "node:crypto";
var StartUnavailable = class extends Error {
  pid;
  constructor(pid) {
    super(`admission inventory: start time unavailable for pid ${pid}`);
    this.pid = pid;
  }
};
var pause = (ms) => new Promise((done) => setTimeout(done, ms));
async function bounded(work) {
  let timer;
  try {
    return await Promise.race([work, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("admission inventory timed out")), 5e3);
    })]);
  } finally {
    clearTimeout(timer);
  }
}
async function inventory2(ctx) {
  const rows = await bounded(ctx.admissionInventory ? ctx.admissionInventory() : nativeInventory(ctx));
  if (!Array.isArray(rows) || rows.length > 2e4 || rows.some((r) => !Number.isSafeInteger(r.pid) || r.pid < 1 || !Number.isSafeInteger(r.ppid) || r.ppid < 0 || typeof r.pi !== "boolean" || r.pi && !r.cwd) || new Set(rows.map((r) => r.pid)).size !== rows.length) {
    throw new Error("admission inventory malformed or identity unavailable");
  }
  const unreadable = rows.find((r) => typeof r.start !== "string" || !r.start.trim());
  if (unreadable) throw new StartUnavailable(unreadable.pid);
  return rows;
}
async function nativeInventory(ctx) {
  const result2 = await ctx.run("ps", ["-A", "-o", "pid=,ppid=,lstart=,comm="], { timeoutMs: 4e3, env: { TZ: "UTC", LC_ALL: "C" } });
  if (result2.code !== 0 || result2.timedOut || !result2.stdout.trim()) throw new Error("admission inventory unavailable");
  const rows = [];
  for (const line of result2.stdout.trim().split("\n")) {
    const m = /^(\d+)\s+(\d+)\s+(\S+\s+\S+\s+\d+\s+\d+:\d+:\d+\s+\d+)\s+(.+)$/.exec(line.trim());
    if (!m) throw unreadableProcess(line);
    const row = { pid: Number(m[1]), ppid: Number(m[2]), start: m[3].replace(/\s+/g, " "), pi: basename5(m[4]) === "pi" };
    if (row.pi) {
      if (ctx.readCwd) row.cwd = await ctx.readCwd(row.pid);
      else {
        const cwd = ctx.platform === "darwin" ? await ctx.run("lsof", ["-a", "-p", String(row.pid), "-d", "cwd", "-Fn"], { timeoutMs: 4e3 }) : await ctx.run("readlink", [`/proc/${row.pid}/cwd`], { timeoutMs: 4e3 });
        if (cwd.code !== 0 || cwd.timedOut) throw new Error(`admission cwd unavailable for ${row.pid}`);
        row.cwd = ctx.platform === "darwin" ? cwd.stdout.split("\n").find((s) => s.startsWith("n"))?.slice(1) : cwd.stdout.trim();
      }
      if (row.cwd) row.cwd = ctx.realpath(row.cwd);
    }
    rows.push(row);
  }
  return rows;
}
function unreadableProcess(line) {
  const pid = /^\s*(\d+)\s+\d+(?:\s|$)/.exec(line);
  return pid ? new StartUnavailable(Number(pid[1])) : new Error("admission inventory malformed");
}
function privateDir(path) {
  mkdirSync12(path, { recursive: true, mode: 448 });
  const stat2 = lstatSync6(path);
  if (!stat2.isDirectory() || (stat2.mode & 63) !== 0) throw new Error("admission directory must be private and not a symlink");
}
async function locked(dir, work) {
  privateDir(dir);
  const lock = join35(dir, "lock");
  const deadline = Date.now() + 2e3;
  for (; ; ) {
    try {
      mkdirSync12(lock, { mode: 448 });
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (Date.now() >= deadline) throw new Error("admission lock busy/uncertain; retry after inspecting its controller (no age-based removal)");
      await pause(20);
    }
  }
  try {
    return await work();
  } finally {
    rmdirSync(lock);
  }
}
function identity(value) {
  return value && Number.isSafeInteger(value.pid) && value.pid > 0 && typeof value.start === "string" && value.start.trim().length > 0;
}
function readLease(file) {
  if (!lstatSync6(file).isFile()) throw new Error("admission lease is not a regular file");
  const v = JSON.parse(readFileSync18(file, "utf8"));
  if (v?.version !== 1 && v?.version !== 2) throw new Error("admission lease malformed");
  if (!identity(v.owner) || v.child !== void 0 && !identity(v.child)) {
    throw uncertainLease(file, "recorded owner or child identity unreadable");
  }
  if (v.priorPi !== void 0 && (!Array.isArray(v.priorPi) || !v.priorPi.every(identity)) || !["worker", "orchestration"].includes(v.pool) || [v.token, v.root, v.cwd, v.id].some((s) => typeof s !== "string" || !s)) throw new Error("admission lease malformed");
  return v;
}
function store(file, lease) {
  const temp = `${file}.${randomUUID5()}.tmp`;
  writeFileSync9(temp, JSON.stringify(lease), { mode: 384, flag: "wx" });
  renameSync6(temp, file);
}
function alive2(id, rows) {
  return rows.some((row) => row.pid === id.pid && row.start === id.start);
}
function below2(row, owner, rows) {
  const seen = /* @__PURE__ */ new Set();
  let at = row;
  while (at && !seen.has(at.pid)) {
    if (at.pid === owner.pid) return at.start === owner.start;
    seen.add(at.pid);
    at = rows.find((r) => r.pid === at.ppid);
  }
  return false;
}
function maybeOwnedPi(pi, lease, all, rows) {
  if (!pi.pi) return false;
  if (pi.cwd === lease.cwd || below2(pi, lease.owner, rows)) return true;
  if (lease.priorPi?.some((prior) => prior.pid === pi.pid && prior.start === pi.start)) return false;
  return !all.some((other) => other.token !== lease.token && [other.owner, other.child].some((id) => id && alive2(id, rows) && below2(pi, id, rows)));
}
function uncertainPi(lease, all, rows) {
  return rows.some((pi) => maybeOwnedPi(pi, lease, all, rows));
}
function registry2(dir) {
  return readdirSync14(dir).filter((n) => n.endsWith(".json")).map((n) => {
    const file = join35(dir, n);
    return { file, lease: readLease(file) };
  });
}
var MOVE_LEASE = "confirm neither the recorded owner nor any child is still running, then move this lease out of the admission directory";
function uncertainLease(file, detail) {
  return new Error(`admission lease uncertain: ${file}: ${detail}; ${MOVE_LEASE}`);
}
async function leaseInventory(ctx, entries) {
  try {
    return await inventory2(ctx);
  } catch (error) {
    if (error instanceof StartUnavailable) {
      const entry2 = entries.find(({ lease }) => lease.owner.pid === error.pid || lease.child?.pid === error.pid);
      if (entry2) throw uncertainLease(entry2.file, `start time unavailable for pid ${error.pid}`);
    }
    throw error;
  }
}
var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var two = (n) => String(n).padStart(2, "0");
var LSTART = /^[A-Z][a-z]{2} [A-Z][a-z]{2} +\d{1,2} \d{2}:\d{2}:\d{2} \d{4}$/;
var HOUR_MS = 60 * 60 * 1e3;
function formatStartUtc(d) {
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${d.getUTCFullYear()}`;
}
function legacyStartUtc(start2) {
  if (!LSTART.test(start2)) return void 0;
  const d = new Date(start2);
  if (Number.isNaN(d.getTime())) return void 0;
  return formatStartUtc(d);
}
function ownerStartMillis({ owner: { start: start2 }, version: version2 }) {
  if (!LSTART.test(start2)) return NaN;
  const utc = /* @__PURE__ */ new Date(`${start2} UTC`);
  if (formatStartUtc(utc) !== start2.replace(/ +/g, " ")) return NaN;
  if (version2 === 2) return utc.getTime();
  const local = new Date(start2);
  const offset = local.getTimezoneOffset();
  if (local.getTime() - offset * 6e4 !== utc.getTime()) return NaN;
  const nextOffset = new Date(local.getTime() + 24 * HOUR_MS).getTimezoneOffset();
  const later = new Date(utc.getTime() + nextOffset * 6e4);
  return later.getTimezoneOffset() === nextOffset ? Math.max(local.getTime(), later.getTime()) : local.getTime();
}
function checkLegacyStart({ file, lease }, rows) {
  if (lease.version !== 1) return;
  for (const id of [lease.owner, lease.child]) {
    const row = id && rows.find((r) => r.pid === id.pid);
    if (!id || !row || row.start === id.start) continue;
    if (legacyStartUtc(id.start) !== row.start) {
      throw uncertainLease(file, `start time differs for pid ${id.pid} in a legacy lease without a known timezone or locale`);
    }
    id.start = row.start;
  }
  for (const prior of lease.priorPi ?? []) prior.start = legacyStartUtc(prior.start) ?? prior.start;
}
function checkUnrecordedChild({ file, lease }, all, rows, now) {
  const age2 = now.getTime() - ownerStartMillis(lease);
  if (!(age2 > HOUR_MS) || uncertainPi(lease, all, rows)) throw uncertainLease(file, "dead owner with unrecorded child");
}
function leases(entries, rows, ctx) {
  const all = entries.map((e) => e.lease);
  for (const entry2 of entries) checkLegacyStart(entry2, rows);
  return entries.flatMap((entry2) => {
    const { file, lease } = entry2;
    if (alive2(lease.owner, rows)) return [entry2];
    if (!lease.child) checkUnrecordedChild(entry2, all, rows, ctx.now());
    else if (alive2(lease.child, rows) || uncertainPi(lease, all, rows)) return [entry2];
    unlinkSync5(file);
    return [];
  });
}
function duplicateLease({ file, lease }, entries, rows) {
  const ownerLive = alive2(lease.owner, rows);
  const childLive = lease.child !== void 0 && alive2(lease.child, rows);
  const owner = `owner pid ${lease.owner.pid} (${ownerLive ? "live" : "dead"})`;
  const child = lease.child ? `child pid ${lease.child.pid} (${childLive ? "live" : "dead"})` : "child pid unrecorded";
  const blocker = `already running in ${lease.cwd}: admission lease ${file} (${owner}, ${child})`;
  if (ownerLive || childLive || !lease.child) return new Error(`${blocker}; ${MOVE_LEASE}`);
  const all = entries.map((e) => e.lease);
  const pids = rows.filter((pi) => maybeOwnedPi(pi, lease, all, rows)).map((pi) => pi.pid);
  return new Error(`${blocker}; ownership cannot be ruled out because of unlisted Pi processes (pids ${pids.join(", ")}); ${MOVE_LEASE}`);
}
async function admit(ctx, request2, beforeLaunch) {
  const dir = join35(ctx.piAgentDir, "lanes-admission");
  const lease = await locked(dir, async () => {
    const entries = registry2(dir);
    const rows = await leaseInventory(ctx, entries);
    const owner = rows.find((r) => r.pid === process.pid);
    if (!owner) throw new Error("admission controller identity unavailable");
    const active = leases(entries, rows, ctx);
    const pis = rows.filter((r) => r.pi);
    const blocker = active.find(({ lease: lease2 }) => lease2.cwd === request2.cwd);
    if (blocker) throw duplicateLease(blocker, entries, rows);
    const pi = pis.find((p) => p.cwd === request2.cwd);
    if (pi) throw new Error(`already running in ${request2.cwd} (Pi pid ${pi.pid})`);
    const value = {
      version: 2,
      token: randomUUID5(),
      owner: { pid: owner.pid, start: owner.start },
      root: request2.root,
      cwd: request2.cwd,
      id: request2.id,
      pool: request2.pool,
      priorPi: pis.map((p) => ({ pid: p.pid, start: p.start }))
    };
    const file2 = join35(dir, `${value.token}.json`);
    store(file2, value);
    try {
      await beforeLaunch?.();
    } catch (e) {
      unlinkSync5(file2);
      throw e;
    }
    return value;
  });
  const file = join35(dir, `${lease.token}.json`);
  return {
    async child(pid) {
      return locked(dir, async () => {
        const row = (await inventory2(ctx)).find((r) => r.pid === pid);
        if (!row || row.ppid !== process.pid) throw new Error("admission child identity unavailable; lease retained");
        lease.child = { pid, start: row.start };
        store(file, lease);
        return lease.child;
      });
    },
    async release() {
      await locked(dir, async () => {
        const current = readLease(file);
        if (current.token !== lease.token || current.owner.pid !== process.pid || current.owner.start !== lease.owner.start) throw new Error("admission lease ownership changed");
        const entries = registry2(dir);
        const rows = await leaseInventory(ctx, entries);
        if (lease.child && alive2(lease.child, rows) || uncertainPi(lease, entries.map((e) => e.lease), rows)) throw new Error("admission child cleanup uncertain; lease retained");
        unlinkSync5(file);
      });
    }
  };
}

// src/lanes/trust.ts
import { existsSync as existsSync12 } from "node:fs";
import { join as join36, sep as sep2 } from "node:path";
var PROJECT_FILES = [
  ".pi/settings.json",
  ".pi/mcp.json",
  ".pi/extensions",
  ".pi/skills",
  ".pi/prompts",
  ".pi/themes",
  ".pi/SYSTEM.md",
  ".pi/APPEND_SYSTEM.md",
  ".agents/skills"
];
function approveProjectTrust(c, root, target, ctx) {
  try {
    const lane = target.lane;
    if (c.launch.approveProjectTrust !== true || target.coordinator || !lane || lane.retired) return false;
    if (!lane.repo || lane.cwd !== void 0) return false;
    const base = ctx.realpath(expand(c.worktreesDir, c, root, ctx.home));
    const expected = join36(base, lane.worktree), actual = ctx.realpath(target.cwd);
    return actual === expected && actual.startsWith(base + sep2);
  } catch {
    return false;
  }
}
function hasProjectFiles(cwd) {
  return PROJECT_FILES.some((f) => existsSync12(join36(cwd, f)));
}

// src/lanes/commands/run.ts
function nativeSpawn(exe, args, options) {
  const child = spawn2(exe, args, { ...options, stdio: "inherit", shell: false });
  const done = new Promise((resolve12, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve12({ code, signal }));
  });
  return { pid: child.pid ?? 0, done, signal: (signal) => {
    child.kill(signal);
  } };
}
var DEFAULT_COORDINATOR_MODEL = "anthropic/claude-opus-5-6";
var DEFAULT_LANE_MODEL = "anthropic/claude-sonnet-5-6";
async function run(id, opts, c, root, ctx, beforeLaunch) {
  const target = laneTarget(id, c, root, ctx);
  if (target.lane?.retired) throw new Error(`lane ${id} is retired; add a fresh lane instead`);
  if (!opts["from-handoff"] && parseStatus(await backendFor(c, ctx, root).status(target.id)).kind === "closed") throw new Error(`lane ${id} is closed`);
  const prompt = expand(target.coordinator ? c.coordinator.prompt : target.lane.prompt, c, root, ctx.home);
  if (!existsSync13(target.cwd) || !statSync10(target.cwd).isDirectory()) throw new Error(`cwd not found: ${target.cwd}`);
  if (!existsSync13(prompt) || !statSync10(prompt).isFile()) throw new Error(`prompt not found: ${prompt}`);
  let wrapper = ctx.which(c.launch.wrapper);
  if (!wrapper) {
    wrapper = ctx.which("pi");
    if (!wrapper) throw new Error("pi not found");
    ctx.err("pi-session not found; starting pi directly (no relaunch after a context handoff)");
  }
  if (!target.coordinator || !c.launch.preapproveMcp) await preapprove(ctx, target.cwd, c.launch.preapproveMcp);
  const lease = await admit(ctx, {
    root: ctx.realpath(root),
    cwd: ctx.realpath(target.cwd),
    id: target.id,
    pool: target.coordinator || ["repo-orch", "sub-orch"].includes(target.lane?.role ?? "") ? "orchestration" : "worker"
  }, beforeLaunch);
  const env = { ...ctx.env };
  for (const name of c.launch.unsetEnv) delete env[name];
  const messages2 = expand(c.messages.dir, c, root, ctx.home);
  Object.assign(env, { PI_ORCH_ID: target.id, LANES_DIR: root, INBOX_DIR: messages2, LANE_STATUS_DIR: join37(messages2, "status") });
  const approve = approveProjectTrust(c, root, target, ctx);
  if (approve) ctx.out(`project trust approved for ${target.cwd} (launch.approveProjectTrust)`);
  else if (!target.coordinator && !c.launch.approveProjectTrust && hasProjectFiles(target.cwd))
    ctx.out("pi will ask for project trust; set launch.approveProjectTrust to true in lanes.json to approve lanes-created worktrees");
  const model = target.coordinator ? c.launch.coordinatorModel ?? DEFAULT_COORDINATOR_MODEL : target.lane?.model ?? c.launch.laneModel ?? DEFAULT_LANE_MODEL;
  const piArgs = [...approve ? ["--approve"] : [], "--model", model, `@${prompt}`];
  let child;
  try {
    child = (ctx.spawnInherited ?? nativeSpawn)(wrapper, piArgs, { cwd: target.cwd, env });
  } catch (e) {
    await lease.release();
    throw e;
  }
  let settled = false;
  const outcome = child.done.then((value) => {
    settled = true;
    return { value };
  }, (error) => {
    settled = true;
    return { error };
  });
  if (child.pid > 0) {
    try {
      writeRegistration(root, { id: target.id, pid: child.pid, cwd: target.cwd, startedAt: ctx.now().toISOString() });
    } catch (e) {
      ctx.err(`registration: ${e.message}`);
    }
  }
  let verified;
  const identity2 = new Promise((resolve12) => {
    verified = resolve12;
  });
  const handlers = /* @__PURE__ */ new Map();
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    const handler = () => {
      void identity2.then(async (start2) => {
        if (settled) return;
        if (start2) {
          const rows = await inventory2(ctx);
          if (settled) return;
          const row = rows.find((r) => r.pid === child.pid);
          if (row?.start === start2) {
            child.signal(signal);
            return;
          }
        }
        ctx.err("admission cancellation identity uncertain; child not signalled, lease retained until confirmed exit");
      }).catch((e) => ctx.err(e.message));
    };
    handlers.set(signal, handler);
    process.on(signal, handler);
  }
  let result2;
  try {
    try {
      verified((await lease.child(child.pid)).start);
    } catch (e) {
      verified(void 0);
      ctx.err(e.message);
    }
    const completed = await outcome;
    if ("error" in completed) throw completed.error;
    result2 = completed.value;
  } finally {
    settled = true;
    verified(void 0);
    for (const [signal, handler] of handlers) process.off(signal, handler);
    if (child.pid > 0) {
      try {
        retireRegistration(root, target.id, ctx.now().toISOString());
      } catch (e) {
        ctx.err(`registration: ${e.message}`);
      }
    }
    try {
      await lease.release();
    } catch (e) {
      ctx.err(e.message);
    }
  }
  if (result2.signal) {
    if (!ctx.spawnInherited) process.kill(process.pid, result2.signal);
    return 128 + (constants2.signals[result2.signal] ?? 0);
  }
  return result2.code ?? 1;
}

// src/lanes/commands/resume.ts
async function startCommand(id, opts, env) {
  if (opts["from-handoff"]) return fromHandoff({ id, opts }, env);
  return start(id, opts, env.c, env.root, env.ctx);
}
async function runCommand(id, opts, env) {
  if (!opts["from-handoff"]) {
    if (opts["handoff-digest"]) throw new UsageError("--handoff-digest requires --from-handoff");
    return run(id, opts, env.c, env.root, env.ctx);
  }
  if (opts["handoff-digest"] && handoffDigest(id, env.ctx.realpath(filePath(opts["from-handoff"], env)), env) !== opts["handoff-digest"]) throw new Error("handoff launch changed; request a fresh start/resume");
  const prepared = await prepareHandoff({ id, opts }, env);
  if (opts["handoff-digest"] && opts["handoff-digest"] !== prepared.digest) throw new Error("handoff launch changed; request a fresh start/resume");
  return run(id, prepared.opts, prepared.next, env.root, env.ctx, async () => {
    await verifyWorktree(prepared.snapshot, env);
    const current = { ...env, c: loadConfig(env.root) };
    if (handoffDigest(id, prepared.path, current) !== prepared.digest) throw new Error("handoff launch changed; request a fresh start/resume");
    saveConfig(env.root, prepared.next);
  });
}
async function resume(args, opts, env) {
  return fromHandoff({ id: args[0], opts: { ...opts, "from-handoff": args[0] } }, env);
}
function filePath(value, env) {
  return env.c.lanes.some((lane) => lane.id === value) ? join38(env.root, ".state/handoffs", `${value}.md`) : resolve9(env.ctx.cwd, value);
}
function sourceLane(snapshot, env) {
  const { c, ctx, root } = env;
  const lanes = c.lanes.filter((lane) => lane.repo === snapshot.repo && lane.branch === snapshot.branch);
  const source = lanes.find((lane) => ctx.realpath(laneDir(lane, c, root, ctx)) === ctx.realpath(snapshot.worktree));
  if (!source) throw new UsageError("handoff does not match a configured lane worktree");
  return source;
}
function restoreLane(input, env) {
  const { c } = env;
  const { id, path, source } = input;
  validateTarget({ id, source }, env);
  return { ...source, id, prompt: path, retired: false, parent: activeParent(source, env) };
}
function validateTarget({ id, source }, { c }) {
  if (!validNewId(id) || [c.coordinator.id, "ALL", c.messages.broadcast].includes(id)) {
    throw new UsageError("invalid lane id");
  }
  if (id !== source.id && c.lanes.some((lane) => lane.id === id)) throw new UsageError("resume target lane already exists");
}
function activeParent(source, { c }) {
  const parent = effectiveParent(source, c);
  if (parent === c.coordinator.id) return parent;
  if (c.lanes.some((lane) => lane.id === parent && !lane.retired)) return parent;
  return c.coordinator.id;
}
async function verifyWorktree(snapshot, env) {
  requireWorktree(snapshot.worktree);
  const head = await env.ctx.run(
    "git",
    ["--no-optional-locks", "-C", snapshot.worktree, "rev-parse", "HEAD"],
    { timeoutMs: 4e3 }
  );
  if (head.code || head.timedOut) throw new Error("handoff HEAD changed");
  if (head.stdout.trim() !== snapshot.head) throw new Error("handoff HEAD changed");
  await warnDirtyDrift(snapshot, env);
}
async function dirtyTree(snapshot, { ctx }) {
  const args = ["--no-optional-locks", "-C", snapshot.worktree];
  const status2 = await ctx.run("git", [...args, "status", "--porcelain=v1", "--untracked-files=all", "-z"], { timeoutMs: 4e3 });
  requireProbe(status2, "dirty paths unavailable");
  const diff = await ctx.run("git", [...args, "diff", "--binary", "HEAD"], { timeoutMs: 4e3 });
  requireProbe(diff, "dirty digest unavailable");
  const paths = changedPaths(status2.stdout);
  return { paths, digest: treeDigest({ cwd: snapshot.worktree, paths, status: status2.stdout, diff: diff.stdout }) };
}
async function warnDirtyDrift(snapshot, env) {
  try {
    const current = await dirtyTree(snapshot, env);
    if (JSON.stringify(current.paths) !== JSON.stringify([...snapshot.paths].sort())) {
      env.ctx.err("Warning: handoff dirty paths changed; continuing with the preserved worktree");
    }
    if (current.digest !== snapshot.digest) {
      env.ctx.err("Warning: handoff dirty digest changed or missing; continuing with the preserved worktree");
    }
  } catch (e) {
    env.ctx.err(`Warning: could not compare handoff dirty paths/digest: ${e.message}; continuing`);
  }
}
function handoffDigest(id, path, { c, root, ctx }, file = readContext(path)) {
  return createHash5("sha256").update(JSON.stringify({
    id,
    root: ctx.realpath(root),
    c,
    path: ctx.realpath(path),
    handoff: file.digest,
    cwd: ctx.realpath(file.snapshot.worktree)
  })).digest("hex");
}
async function prepareHandoff(input, env) {
  const { c, root, ctx } = env;
  const requested = filePath(input.opts["from-handoff"], env);
  const file = readContext(requested);
  const path = ctx.realpath(requested);
  const digest = handoffDigest(input.id, path, env, file);
  const source = sourceLane(file.snapshot, env);
  await verifyWorktree(file.snapshot, env);
  const restored = restoreLane({ id: input.id, path, source }, env);
  const lanes = c.lanes.filter((lane) => lane.id !== input.id).concat(restored);
  const next = { ...c, lanes };
  validate(next, root, ctx.home);
  if (handoffDigest(input.id, path, env) !== digest) throw new Error("handoff launch changed; request a fresh start/resume");
  const opts = { ...input.opts, "from-handoff": path, "handoff-digest": digest };
  return { next, opts, path, digest, snapshot: file.snapshot };
}
async function fromHandoff(input, env) {
  const prepared = await prepareHandoff(input, env);
  return start(input.id, prepared.opts, prepared.next, env.root, env.ctx);
}
function requireWorktree(path) {
  if (!existsSync14(path) || !statSync11(path).isDirectory()) throw new Error("handoff worktree missing");
}

// src/lanes/commands/send.ts
import { readFileSync as readFileSync19 } from "node:fs";
import { resolve as resolve10 } from "node:path";
async function send(args, opts, c, root, ctx) {
  const [recipient2, topic, file] = args;
  const from = validateMessage({ from: opts.from || ctx.env.PI_ORCH_ID, to: recipient2, topic, file }, opts);
  const deps = { c, root, ctx };
  const to = await resolveRecipient(recipient2, deps);
  const refusal = await guardIssue(to, opts, deps);
  if (refusal) return refusal;
  let body = await messageBody(file, opts, ctx);
  if (!body.trim()) throw new UsageError("empty message body");
  if (opts.force !== void 0) body = `Ownership override (--force): ${opts.force}

${body}`;
  const target = route({ to, from, direct: opts.direct }, c, ctx);
  ctx.out((await backendFor(c, ctx, root).send({ from, to: target, topic, body })).path);
  return 0;
}
function validateMessage(input, opts) {
  if (!input.from) throw new UsageError("set --from or PI_ORCH_ID");
  if (!validId(input.from)) throw new UsageError("invalid from");
  if (!validRecipientId(input.to)) throw new UsageError("invalid to");
  if (!validTopic(input.topic)) throw new UsageError("invalid topic");
  if (opts.m !== void 0 && input.file !== void 0) throw new UsageError("choose a file or -m, not both");
  return input.from;
}
async function messageBody(file, opts, ctx) {
  if (opts.m !== void 0) return opts.m;
  if (file && file !== "-") return readFileSync19(resolve10(ctx.cwd, file), "utf8");
  return file === "-" || !ctx.stdinTTY ? await ctx.readStdin() : "";
}
async function liveRoster({ c, root, ctx }) {
  try {
    const input = await readRoster(c, root, ctx);
    const registered = new Set(input.registrations?.filter((r) => r.alive).map((r) => r.id));
    const rows = buildRoster(input, ctx.now()).rows.filter((row) => liveCandidate(row, registered));
    return { rows, registered };
  } catch {
    return { rows: [], registered: /* @__PURE__ */ new Set() };
  }
}
function liveCandidate(row, registered) {
  if (["retired", "stopped", "unknown"].includes(row.state)) return false;
  return row.pid !== null || registered.has(row.lane);
}
function sharedPrefix(a, b) {
  let length = 0;
  while (length < Math.min(a.length, b.length) && a[length] === b[length]) length++;
  return length;
}
function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 0; i < a.length; i++) {
    const current = [i + 1];
    for (let j = 0; j < b.length; j++) current.push(Math.min(current[j] + 1, previous[j + 1] + 1, previous[j] + Number(a[i] !== b[j])));
    previous = current;
  }
  return previous[b.length];
}
function closestLive(to, rows) {
  const target = to.toLowerCase();
  const ranked = rows.map((row) => ({ row, prefix: sharedPrefix(target, row.lane.toLowerCase()), distance: editDistance(target, row.lane.toLowerCase()) }));
  ranked.sort((a, b) => b.prefix - a.prefix || a.distance - b.distance || Number(b.row.state === "idle") - Number(a.row.state === "idle") || a.row.lane.localeCompare(b.row.lane));
  return ranked.slice(0, 3).map(({ row }) => `${row.lane} [${row.identity}] ${row.repo ?? "-"} ${row.state}`).join(", ");
}
function matchingRecipient(to, ids) {
  if (ids.has(to)) return to;
  const key = to.toLowerCase();
  const matches = [...ids].filter((id) => id.toLowerCase() === key);
  if (matches.length > 1) throw new UsageError(`ambiguous recipient ${to}: ${matches.sort().join(", ")}`);
  return matches[0];
}
async function resolveRecipient(to, deps) {
  const { c, ctx } = deps;
  if (["ALL", c.messages.broadcast, ...c.lanes.map((l) => l.group)].includes(to)) return to;
  const live = await liveRoster(deps);
  const liveIds = live.rows.filter((row) => row.identity !== "unregistered").map((row) => row.lane);
  const ids = /* @__PURE__ */ new Set([c.coordinator.id, ...c.lanes.map((l) => l.id), ...live.registered, ...liveIds]);
  const canonical2 = matchingRecipient(to, ids);
  if (canonical2) return canonical2;
  if (!validId(to)) throw new UsageError("invalid to");
  ctx.err(`warning: unknown recipient ${to}; sending anyway`);
  const candidates = closestLive(to, live.rows);
  if (candidates) ctx.err(`closest live: ${candidates}`);
  return to;
}
function assignmentRepo(to, c) {
  const lanes = c.lanes.filter((l) => l.id === to && !l.retired && !l.closed);
  return lanes.length === 1 ? lanes[0].repo : void 0;
}
function concreteRecipient(to, c) {
  if (["ALL", "BCAST", c.messages.broadcast, ...c.lanes.map((l) => l.group)].includes(to)) {
    throw new UsageError("--issue requires a concrete recipient, not a broadcast or group");
  }
}
function validateForce(opts) {
  if (opts.force === void 0) return;
  if (opts.issue === void 0 || !opts.force.trim()) throw new UsageError("--force requires --issue and a non-blank reason");
}
function unavailableReason(data) {
  if (data.sources.registry.status === "error") return `ownership unavailable: ${data.sources.registry.detail ?? "registry read failed"}`;
  if (data.sources.leases.status === "error") return `ownership unavailable: ${data.sources.leases.detail}`;
}
async function guardIssue(to, opts, deps) {
  const { c, ctx } = deps;
  validateForce(opts);
  if (opts.issue === void 0) return 0;
  concreteRecipient(to, c);
  const issue = parseIssue(opts.issue);
  const repo = issue.repo ?? assignmentRepo(to, c);
  if (!repo) throw new UsageError("issue needs a repo: use OWNER/REPO#N");
  const data = await readIssueRegister(ctx);
  const source = data.sources.registry;
  if (source.status === "missing") {
    ctx.err("issue register not found; ownership not checked");
    return forceNote(opts, ctx);
  }
  const reason = unavailableReason(data) ?? await conflictingOwner(to, { repo, number: issue.number }, deps, data);
  if (!reason) return forceNote(opts, ctx);
  ctx.err(`${repo}#${issue.number}: ${reason}${opts.force === void 0 ? "; use lanes who --issue OWNER/REPO#N, choose the holder, or --force <reason>" : ""}`);
  if (opts.force !== void 0) return forceNote(opts, ctx);
  return 3;
}
function forceNote(opts, ctx) {
  if (opts.force !== void 0) ctx.err(`ownership override (--force): ${opts.force}`);
  return 0;
}
async function recipientSessions(to, deps, data) {
  const input = await readRoster(deps.c, deps.root, deps.ctx, data);
  const recipients = buildRoster(input, deps.ctx.now()).rows.filter((row) => row.lane === to);
  return [...new Set(recipients.flatMap(sessionsForRow))];
}
async function conflictingOwner(to, issue, deps, data) {
  const view = foldRegistry(data.events).get(issueKey(issue.repo, issue.number));
  const { ctx } = deps;
  const now = ctx.now();
  const ownership = ownershipOf({ ...data, view, now });
  if (ownership.verdict === "FREE") return void 0;
  const sessions = await recipientSessions(to, deps, data);
  const conflicts = view.sessions.filter((s) => holding(s.lastState) && data.liveness.has(s.sessionId));
  if (conflicts.length && conflicts.every((s) => data.liveness.get(s.sessionId)?.status === "live" && sessions.includes(s.sessionId))) return void 0;
  const details = view.sessions.map((s) => `${s.sessionId}, branch ${s.branch ?? view.branch ?? "-"}, ${s.lastState ?? view.state}, ${age(s.lastTs, now)}`).join("; ");
  return `${ownership.reason}; ${details}`;
}
function route(input, c, ctx) {
  const sender = c.lanes.find((l) => l.id === input.from && !l.retired);
  if (!routeToParent(input, sender, c)) return input.to;
  const parent = effectiveParent(sender, c);
  if (parent !== input.to) {
    const relationship = sender.repo ? `repo orchestrator of ${sender.repo}` : `parent of ${sender.id}`;
    ctx.err(`routed to ${parent} (${relationship}); --direct to bypass`);
    return parent;
  }
  return input.to;
}
function routeToParent(input, sender, c) {
  if (input.direct || input.to !== c.coordinator.id) return false;
  return Boolean(sender && sender.role !== "repo-orch");
}

// src/lanes/commands/idle-check.ts
async function idleCheck(opts, c, root, ctx) {
  const backend = backendFor(c, ctx, root);
  const silent = [];
  for (const lane of c.lanes) {
    const line = await backend.status(lane.id);
    if (parseStatus(line).kind === "closed" || suppressed(line, ctx.now())) continue;
    const { cwd } = laneTarget(lane.id, c, root, ctx);
    const pid = await piIn(cwd, ctx);
    if (!pid || (await descendants2(ctx, pid)).some((s) => /\bpi-phase run\b/.test(s))) continue;
    const minutes = idleMinutes(cwd, ctx);
    if (minutes !== void 0 && minutes > Number(opts.minutes ?? c.idle?.minutes ?? 75)) silent.push(`${lane.id}:${minutes}m`);
  }
  if (!silent.length) return 1;
  ctx.out(`silent: ${silent.join(" ")}`);
  return 0;
}

// src/lanes/commands/nudge.ts
async function nudge(id, text2, opts, c, root, ctx) {
  text2 = text2.replace(/[\x00-\x1f\x7f]/g, " ").trim();
  if (!text2 || text2.length > 2e3) throw new UsageError("nudge text must be between 1 and 2000 characters");
  const target = laneTarget(id, c, root, ctx);
  const refuse = (why) => {
    ctx.err(`NOT SENT: ${why}`);
    return 3;
  };
  const kind = parseStatus(await backendFor(c, ctx, root).status(target.id)).kind;
  if (kind === "closed") return refuse(`${target.id} is closed`);
  if (kind === "parked") return refuse(`${target.id} is parked; explicitly set working before nudging`);
  const pid = await piIn(target.cwd, ctx);
  if (!pid) return refuse(`no pi running in ${target.cwd}`);
  const tty = await ttyOf(ctx, pid);
  if (!tty) return refuse(`${target.id} has no tty`);
  if (!await foregroundPi(ctx, tty, pid, target.cwd)) return refuse(`no foreground pi on ${tty} (lane stopped or busy in a subshell)`);
  const backend = detectBackend(opts.terminal || c.terminal.backend, ctx);
  if (backend === "print") {
    ctx.out(`nudge ${target.id} (tty ${tty}): type this into its pi session: ${text2}`);
    return 4;
  }
  if (await terminalBackend(backend).nudge(ctx, { tty, text: text2 }) !== "sent") return 4;
  ctx.out(`nudged ${target.id}`);
  return 0;
}

// src/lanes/commands/resume-check.ts
import { existsSync as existsSync15, readFileSync as readFileSync20, statSync as statSync13 } from "node:fs";
import { join as join40 } from "node:path";

// src/lanes/joblogs.ts
import { closeSync as closeSync3, openSync as openSync3, readSync as readSync2, readdirSync as readdirSync15, statSync as statSync12 } from "node:fs";
import { join as join39 } from "node:path";
function parseWatches(text2) {
  return text2.split(/\r?\n/).flatMap((line) => {
    const [tag, label, until2, interval, ...check] = line.split("|");
    if (tag !== "WATCH") return [];
    if (!label || !until2 || !/^\d+$/.test(interval) || Number(interval) <= 0 || !check.join("|")) throw new Error("invalid WATCH line");
    return [{ label, until: until2, interval: Number(interval), check: check.join("|") }];
  });
}
function chunk(path, length, position) {
  const fd = openSync3(path, "r");
  try {
    const b = Buffer.alloc(length);
    return b.subarray(0, readSync2(fd, b, 0, length, position)).toString("utf8");
  } finally {
    closeSync3(fd);
  }
}
function day(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function liveWatch(jobs, watch2, now) {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  for (const date of [now, yesterday]) {
    const dir = join39(jobs, day(date));
    let names;
    try {
      names = readdirSync15(dir);
    } catch (e) {
      if (e.code === "ENOENT") continue;
      throw e;
    }
    for (const name of names.filter((n) => n.endsWith(".log"))) {
      const path = join39(dir, name);
      const stat2 = statSync12(path);
      if (!stat2.isFile() || !chunk(path, Math.min(4096, stat2.size), 0).split("\n")[0].includes(watch2.check)) continue;
      const tail = chunk(path, Math.min(65536, stat2.size), Math.max(0, stat2.size - 65536));
      const last = tail.split("\n").filter((s) => /^--- check .* exit \d+ ---$/.test(s)).at(-1);
      if (watch2.until === "success" && /exit 0 ---$/.test(last || "")) continue;
      if (now.getTime() - stat2.mtimeMs <= (watch2.interval + 90) * 1e3) return true;
    }
  }
  return false;
}

// src/lanes/commands/resume-check.ts
async function livePrs(text2, ctx) {
  if (!ctx.which("gh")) return;
  const refs = new Set(text2.match(/\bPR [A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#\d+/g));
  for (const ref of refs) {
    const [repo, n] = ref.slice(3).split("#");
    let state = "unknown";
    const r = await ctx.run("gh", ["pr", "view", n, "--repo", repo, "--json", "state,mergeStateStatus,headRefOid"], { timeoutMs: 3e4 });
    if (r.code === 0) {
      try {
        const p = JSON.parse(r.stdout);
        state = `${p.state} ${p.mergeStateStatus} ${String(p.headRefOid).slice(0, 9)}`;
      } catch {
      }
    }
    ctx.out(`LIVE    ${ref.slice(3)}: ${state}`);
  }
}
async function resumeCheck(c, root, ctx) {
  const now = ctx.now();
  let bad = false;
  ctx.out(`date: ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`);
  const watches = join40(root, "coordinator/WATCHES.md");
  if (!existsSync15(watches)) {
    ctx.out("MISSING coordinator/WATCHES.md");
    bad = true;
  } else for (const w of parseWatches(readFileSync20(watches, "utf8"))) {
    if (liveWatch(join40(ctx.piAgentDir, "jobs"), w, now)) ctx.out(`OK      watch: ${w.label}`);
    else {
      ctx.out(`MISSING watch: ${w.label} -> job_watch until=${w.until} interval=${w.interval} check from coordinator/WATCHES.md`);
      bad = true;
    }
  }
  const unread2 = await backendFor(c, ctx, root).unread(c.coordinator.id);
  if (unread2 === void 0) {
    ctx.out("MISSING inbox marker: the coordinator inbox watch has not run");
    bad = true;
  } else {
    const old = unread2.filter((m) => now.getTime() - m.at.getTime() > 3e5);
    for (const m of old) ctx.out(`UNREAD  inbox: ${m.name}`);
    if (old.length) bad = true;
    else ctx.out("OK      inbox: no unread backlog");
  }
  const path = join40(root, "coordinator/NOW.md");
  if (!existsSync15(path)) {
    ctx.out("MISSING coordinator/NOW.md");
    bad = true;
  } else {
    await livePrs(readFileSync20(path, "utf8"), ctx);
    const age2 = Math.floor((now.getTime() - statSync13(path).mtimeMs) / 6e4);
    if (age2 > 90) {
      ctx.out(`STALE   NOW.md not updated for ${age2} min`);
      bad = true;
    }
  }
  const questions = join40(ctx.piAgentDir, "local-packages/pi-questions/dist/cli.js");
  if (existsSync15(questions)) {
    const r = await ctx.run(process.execPath, [questions, "list", "--all"], { timeoutMs: 15e3 });
    for (const line of r.stdout.split("\n").filter((s) => /^Q-\d+/.test(s))) ctx.out(`OPEN    ${line}`);
  }
  return bad ? 1 : 0;
}

// src/lanes/commands/green-prs.ts
import { existsSync as existsSync16, mkdirSync as mkdirSync13, readFileSync as readFileSync21, writeFileSync as writeFileSync10 } from "node:fs";
import { join as join41 } from "node:path";

// src/lanes/stale-check.ts
var completedCheck = (check) => check.status === "completed" && ["success", "skipped", "neutral"].includes(check.conclusion);
function usableChecks(checks2, head) {
  if (!checks2.check_runs.length) return false;
  if (checks2.total_count > checks2.check_runs.length) return false;
  return checks2.check_runs.every(completedCheck) && checks2.check_runs.every((check) => check.head_sha === head);
}
var sha = (value) => typeof value === "string" && /^[a-f0-9]{40,64}$/.test(value);
async function api(ctx, path, budget) {
  if (budget.remaining-- <= 0) throw new Error("API budget exhausted");
  const r = await ctx.run("gh", ["api", path], { timeoutMs: 5e3 });
  if (r.code !== 0 || r.timedOut) throw new Error("API unavailable");
  return JSON.parse(r.stdout);
}
async function ciHead({ repo, pr }, ctx, budget) {
  if (!sha(pr.headRefOid)) throw new Error("missing CI head");
  const checks2 = await api(ctx, `repos/${repo}/commits/${pr.headRefOid}/check-runs?per_page=100`, budget);
  if (!usableChecks(checks2, pr.headRefOid)) throw new Error("incomplete CI evidence");
  return pr.headRefOid;
}
async function comparisonBase(repo, head, ctx, budget) {
  const comparison = await api(ctx, `repos/${repo}/compare/main...${head}`, budget);
  if (!sha(comparison.merge_base_commit.sha)) throw new Error("missing merge base");
  if (!sha(comparison.base_commit.sha)) throw new Error("missing main head");
  return comparison;
}
var fileNames = (file) => file.previous_filename ? [file.filename, file.previous_filename] : [file.filename];
async function overlapCount({ repo, pr }, comparison, ctx, budget) {
  const files = await api(ctx, `repos/${repo}/pulls/${pr.number}/files?per_page=100`, budget);
  if (files.length >= 100) throw new Error("PR files truncated");
  const paths = new Set(files.flatMap(fileNames));
  const main2 = await api(ctx, `repos/${repo}/compare/${comparison.merge_base_commit.sha}...${comparison.base_commit.sha}`, budget);
  if (!Array.isArray(main2.files)) throw new Error("missing main files");
  if (main2.files.length >= 300) throw new Error("main files truncated");
  return main2.files.filter((f) => fileNames(f).some((path) => paths.has(path))).length;
}
function freshnessNotice(overlap, head) {
  const evidence = `CI head ${head.slice(0, 12)}`;
  return overlap ? `stale: main changed ${overlap} overlapping files since CI (${evidence}); merge main + rerun CI + review before merging` : `fresh: no overlapping main changes since CI (${evidence})`;
}
async function staleness({ repo, pr }, ctx, budget) {
  try {
    const ref = { repo, pr };
    const head = await ciHead(ref, ctx, budget);
    const comparison = await comparisonBase(repo, head, ctx, budget);
    const overlap = await overlapCount(ref, comparison, ctx, budget);
    const current = await api(ctx, `repos/${repo}/pulls/${pr.number}`, budget);
    if (current.head.sha !== head) throw new Error("PR moved during comparison");
    return freshnessNotice(overlap, head);
  } catch {
    return "staleness unknown: CI/main comparison unavailable or incomplete; verify before merging";
  }
}
async function annotatedRefs(refs, details, ctx) {
  const budget = { remaining: 20 };
  const lines = [];
  for (const ref of refs) lines.push(`${ref} \u2014 ${await staleness(details.get(ref), ctx, budget)}`);
  return lines.join("\n");
}

// src/lanes/commands/green-prs.ts
function green(pr, excluded) {
  return !pr.isDraft && !pr.labels.some((l) => excluded.includes(l.name)) && pr.statusCheckRollup.length > 0 && pr.statusCheckRollup.every((s) => ["SUCCESS", "SKIPPED", "NEUTRAL"].includes(s.conclusion ?? s.state ?? ""));
}
function addRefs(refs, details, { repo, prs, excluded }) {
  for (const pr of prs.filter((p) => green(p, excluded))) {
    const ref = `${repo}#${pr.number}`;
    refs.push(ref);
    details.set(ref, { repo, pr });
  }
}
async function greenPrs(opts, c, root, ctx) {
  if (opts.new && opts.ack) throw new UsageError("--new and --ack are mutually exclusive");
  const repos = c.github?.repos.length ? c.github.repos : [.../* @__PURE__ */ new Set([...c.lanes.map((l) => l.repo).filter((repo) => typeof repo === "string"), ...Object.keys(c.repos)])];
  if (!repos.length) {
    ctx.err("no repositories configured (lanes.json github.repos)");
    return 1;
  }
  if (!ctx.which("gh")) {
    ctx.err("gh not found");
    return 2;
  }
  const refs = [];
  const details = /* @__PURE__ */ new Map();
  for (const repo of repos) {
    const r = await ctx.run("gh", ["pr", "list", "--repo", repo, "--author", c.github?.author || "@me", "--state", "open", "--limit", "100", "--json", "number,headRefOid,isDraft,labels,statusCheckRollup"], { timeoutMs: 3e4 });
    if (r.code !== 0 || r.timedOut) {
      ctx.err(`gh pr list failed for ${repo}: ${r.stderr.trim()}`);
      return 2;
    }
    try {
      const prs = JSON.parse(r.stdout);
      addRefs(refs, details, { repo, prs, excluded: c.github?.excludeLabels || [] });
    } catch {
      ctx.err(`invalid gh pr list response for ${repo}`);
      return 2;
    }
  }
  refs.sort();
  const ack = join41(root, ".state/green-ack");
  if (opts.ack) {
    mkdirSync13(join41(root, ".state"), { recursive: true });
    writeFileSync10(ack, refs.length ? `${refs.join("\n")}
` : "");
    ctx.out(`acked ${refs.length}`);
    return 0;
  }
  const previous = opts.new && existsSync16(ack) ? readFileSync21(ack, "utf8").split(/\r?\n/) : [];
  const output = opts.new ? refs.filter((r) => !previous.includes(r)) : refs;
  if (output.length) ctx.out(await annotatedRefs(output, details, ctx));
  return opts.new && !output.length ? 1 : 0;
}

// src/lanes/commands/close.ts
import { existsSync as existsSync18 } from "node:fs";
import { basename as basename7, dirname as dirname9 } from "node:path";

// src/lanes/commands/close-remove.ts
import { cpSync, existsSync as existsSync17, mkdirSync as mkdirSync14, realpathSync as realpathSync3 } from "node:fs";
import { basename as basename6, dirname as dirname8, join as join42 } from "node:path";
var GIT_MS = 1e4;
var AI_WORK = ".ai-work";
var left = (why) => ({ ok: false, why });
async function git(ctx, dir, args) {
  try {
    const r = await ctx.run("git", ["-C", dir, ...args], { timeoutMs: GIT_MS });
    return r.timedOut ? void 0 : { code: r.code, out: r.stdout };
  } catch {
    return void 0;
  }
}
async function piBlocker(ctx, { id, cwd }) {
  const where = real(cwd);
  if (!where) return "worktree path could not be resolved";
  const found = await runningPiChecked(ctx);
  if (found.procs.some((p) => p.cwd === where)) return `${id} is still running`;
  return found.ok ? void 0 : "running pi processes could not be fully checked";
}
var real = (p) => {
  try {
    return realpathSync3(p);
  } catch {
    return void 0;
  }
};
var inAiWork = (path) => path === AI_WORK || path.startsWith(`${AI_WORK}/`);
function foreign(porcelain) {
  return porcelain.split("\n").filter((l) => l.trim()).filter((l) => {
    return !inAiWork(l.slice(3).replace(/^"|"$/g, ""));
  });
}
async function isClean(ctx, { cwd }) {
  const top = await git(ctx, cwd, ["rev-parse", "--path-format=absolute", "--show-toplevel"]);
  const root = top?.code === 0 ? real(top.out.trim()) : void 0;
  if (!root || root !== real(cwd)) return left("worktree root could not be verified");
  const status2 = await git(ctx, cwd, ["status", "--porcelain", "--ignored"]);
  if (!status2 || status2.code !== 0) return left("git status failed");
  const other = foreign(status2.out);
  return other.length ? left(`worktree is dirty (${other.length} path${other.length === 1 ? "" : "s"}, e.g. ${other[0].trim()})`) : { ok: true };
}
async function isMerged(ctx, { clone, cwd }) {
  const head = await git(ctx, clone, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  const ref = head?.code === 0 ? head.out.trim() : "";
  if (!ref) return left("default branch unknown");
  const merged = await git(ctx, cwd, ["merge-base", "--is-ancestor", "HEAD", ref]);
  if (!merged) return left("merge check failed");
  if (merged.code === 1) return left("not merged");
  return merged.code === 0 ? { ok: true } : left("merge check failed");
}
async function archive3(ctx, { clone, cwd }) {
  const src = join42(cwd, AI_WORK);
  if (!existsSync17(src)) return { ok: true };
  const base = join42(clone, AI_WORK, "keep", "removed-worktrees", basename6(cwd));
  const dest = existsSync17(base) ? `${base}-${ctx.now().getTime()}` : base;
  const ignored = await git(ctx, clone, ["check-ignore", "-q", dest]);
  if (!ignored || ignored.code !== 0) return left(`archive path is not git-ignored: ${dest}`);
  try {
    mkdirSync14(dirname8(dest), { recursive: true });
    cpSync(src, dest, { recursive: true, errorOnExist: true, force: false });
  } catch (error) {
    return left(`archive of ${AI_WORK} failed: ${error.message}`);
  }
  return { ok: true };
}
async function checks(wt, ctx) {
  if (!existsSync17(wt.cwd)) return left("worktree already removed");
  const blocker = await piBlocker(ctx, wt);
  if (blocker) return left(blocker);
  for (const step of [() => isClean(ctx, wt), () => isMerged(ctx, wt), () => archive3(ctx, wt)]) {
    const verdict2 = await step();
    if (!verdict2.ok) return verdict2;
  }
  return { ok: true };
}
async function tryRemove(id, cwd, clone, ctx) {
  if (!clone) return "worktree left: clone could not be determined";
  const wt = { id, cwd, clone };
  const verdict2 = await checks(wt, ctx);
  if (!verdict2.ok) return `worktree left: ${verdict2.why}`;
  await git(ctx, clone, ["worktree", "unlock", cwd]);
  const removed = await git(ctx, clone, ["worktree", "remove", cwd]);
  if (removed?.code === 0) return `worktree removed: ${cwd} (${AI_WORK} archived under ${join42(clone, AI_WORK, "keep", "removed-worktrees")}; branch kept)`;
  await git(ctx, clone, ["worktree", "lock", "--reason", `lanes ${id}`, cwd]);
  return "worktree left: git refused to remove it (re-locked)";
}

// src/lanes/commands/close.ts
function closeBody(id, to, reason, unread2) {
  const body = [
    `Lane ${id} is closed.${to ? ` Reassigned to ${to}.` : ""}${reason ? ` Reason: ${clean(reason)}` : ""}`,
    "",
    `${to ? `${to}: pick up` : "Pick up"} the work and any unread messages of ${id}. No message file was moved or edited.`,
    ""
  ];
  if (unread2 === void 0) body.push(`Unread inbox of ${id}: none known (${id}-inbox.marker does not exist).`);
  else if (unread2.length) body.push(`Unread inbox files of ${id} (newer than ${id}-inbox.marker):`, ...unread2.map((m) => `- ${m.name}`));
  else body.push(`Unread inbox files of ${id}: none.`);
  return `${body.join("\n")}
`;
}
var BUSY_CHILD = /^(dotnet|vstest.*|testhost.*|npm|yarn|pnpm|pi-phase|git|docker|make)$/i;
var isBusyChild = (cmd) => /\bpi-phase run\b/.test(cmd) || BUSY_CHILD.test(basename7(cmd.split(/\s+/)[0]));
async function quitRefusal(session, ctx) {
  const busy = (await descendants2(ctx, session.pid)).filter(isBusyChild);
  if (busy.length) return `busy children: ${busy.join(" ")}`;
  const age2 = idleMinutes(session.cwd, ctx);
  return age2 !== void 0 && age2 < 3 ? "session wrote less than 180s ago" : void 0;
}
async function awaitExit2(pid, ctx) {
  for (let i = 0; i < 10; i++) {
    await (ctx.sleep ? ctx.sleep(1e3) : new Promise((done) => setTimeout(done, 1e3)));
    if (!await alive(ctx, pid)) return true;
  }
  return false;
}
async function quit(session, c, root, ctx) {
  const refusal = await quitRefusal(session, ctx);
  if (refusal) {
    ctx.err(`REFUSED: ${refusal}`);
    return false;
  }
  if (await nudge(session.id, "/quit", {}, c, root, ctx) !== 0) return false;
  if (await awaitExit2(session.pid, ctx)) return true;
  ctx.err(`REFUSED: pi ${session.pid} did not quit`);
  return false;
}
var gitAnswered = (r) => r.code === 0 && !r.timedOut && r.stdout.trim() !== "";
async function removalHint(cwd, ctx) {
  if (!existsSync18(cwd)) return { text: "worktree already removed; no removal hint" };
  const common = await ctx.run("git", ["-C", cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeoutMs: 1e4 });
  if (!gitAnswered(common)) throw new Error("cannot find clone for worktree removal hint");
  const dir = dirname9(common.stdout.trim());
  const clone = shellQuote(dir);
  const wt = shellQuote(cwd);
  return { text: `when merged, remove the worktree: git -C ${clone} worktree unlock ${wt} && git -C ${clone} worktree remove ${wt}`, clone: dir };
}
function persistClosed(c, root, record2) {
  c.lanes.find((l) => l.id === record2.id).closed = { reason: record2.reason, by: record2.by, at: record2.at.toISOString() };
  try {
    saveConfig(root, c);
  } catch (error) {
    throw new Error(`cannot write closed state to lanes.json: ${error.message}`);
  }
}
var isValidOther = (candidate, id) => validId(candidate) && candidate !== id;
var isKnownParty = (candidate, c) => candidate === c.coordinator.id || c.lanes.some((l) => l.id === candidate);
function parseClose(id, opts, c, ctx) {
  if (!c.lanes.some((l) => l.id === id)) throw new UsageError(`not a lane: ${id}`);
  const to = opts["reassign-to"];
  const from = opts.from || ctx.env.PI_ORCH_ID || c.coordinator.id;
  if (to && !isValidOther(to, id)) throw new UsageError("--reassign-to must be a valid id different from the closed lane");
  if (!validId(from)) throw new UsageError("invalid sender id");
  if (to && !isKnownParty(to, c)) ctx.err(`unknown reassignment target: ${to}`);
  return { to, from };
}
async function announce(closing, unread2, backend, ctx, at) {
  const { id, to, from, reason } = closing;
  const line = closedLine(to, reason, at);
  await backend.setStatus(id, line);
  const topic = `lane-closed-${id.toLowerCase()}`;
  const message = await backend.postPassive({ topic, body: closeBody(id, to, reason, unread2) });
  ctx.out(`${id}: ${line}`);
  ctx.out(message.path);
  if (!to || to === from) return;
  const wake = await backend.send({ from, to, topic, body: `Lane ${id} closed, pick up its work; details in ${message.name}
` });
  ctx.out(wake.path);
}
async function removeWorktree(id, cwd, clone, keep2, ctx) {
  if (!existsSync18(cwd)) return false;
  const status2 = keep2 ? "worktree left: --keep-worktree" : await tryRemove(id, cwd, clone, ctx);
  ctx.out(status2);
  return status2.startsWith("worktree removed");
}
async function stopSession(id, session, quitRequested, c, root, ctx) {
  if (!session) return true;
  if (!quitRequested) {
    ctx.err(`${id} is still running; type /quit in its session or use --quit`);
    return true;
  }
  return quit(session, c, root, ctx);
}
async function close(id, opts, c, root, ctx) {
  const { to, from } = parseClose(id, opts, c, ctx);
  const target = laneTarget(id, c, root, ctx);
  const hint = await removalHint(target.cwd, ctx);
  const backend = backendFor(c, ctx, root);
  const unread2 = await backend.unread(id, { groups: target.lane?.group ? [target.lane.group] : [] });
  const pid = existsSync18(target.cwd) ? await piIn(target.cwd, ctx) : void 0;
  if (!await stopSession(id, pid ? { id, pid, cwd: target.cwd } : void 0, Boolean(opts.quit), c, root, ctx)) return 1;
  const at = ctx.now();
  persistClosed(c, root, { id, reason: opts.reason || "", by: from, at });
  await announce({ id, to, from, reason: opts.reason }, unread2, backend, ctx, at);
  if (await removeWorktree(id, target.cwd, hint.clone, Boolean(opts["keep-worktree"]), ctx)) return 0;
  ctx.out(hint.text);
  return 0;
}

// src/lanes/commands/status.ts
import { existsSync as existsSync19 } from "node:fs";
async function status(c, root, ctx, all = false) {
  const backend = backendFor(c, ctx, root);
  const processes = await runningPi(ctx);
  const rows = [["LANE", "ROLE", "PARENT", "REPO", "BRANCH", "RUN", "IDLE", "STATUS", "LAST MESSAGE"]];
  for (const lane of statusLanes({ c, root, ctx }, all)) {
    const pid = findPid(lane.cwd, processes, ctx);
    const messages2 = [
      ...await backend.inbox(lane.id, { groups: lane.group ? [lane.group] : [] }),
      ...await backend.list({ from: lane.id, limit: 1 })
    ].sort((a, b) => b.at.getTime() - a.at.getTime());
    rows.push([
      lane.label,
      lane.role,
      lane.parent,
      lane.repo ?? "-",
      lane.branch ?? "-",
      pid,
      String(idleMinutes(lane.cwd, ctx, { mainOnly: true }) ?? "-"),
      await backend.status(lane.id) || "-",
      lastMessage2(messages2[0], ctx)
    ]);
  }
  warnMissingOrchestrators(c, ctx);
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  ctx.out(rows.map((r) => r.map((s, i) => i === r.length - 1 ? s : s.padEnd(widths[i])).join("  ")).join("\n"));
  if (all) showClosed(c, ctx);
  return 0;
}
function statusLanes(env, all) {
  const { c, root, ctx } = env;
  return [
    {
      id: c.coordinator.id,
      repo: "-",
      branch: "-",
      group: null,
      role: "coord",
      parent: "-",
      label: c.coordinator.id,
      cwd: expand(c.coordinator.cwd, c, root, ctx.home)
    },
    ...laneTree(c, all).filter(({ lane }) => !lane.closed).map(({ lane, depth }) => ({
      ...lane,
      role: lane.role || "lane",
      parent: effectiveParent(lane, c),
      label: "  ".repeat(depth) + lane.id,
      cwd: laneDir(lane, c, root, ctx)
    }))
  ];
}
function showClosed(c, ctx) {
  const lanes = c.lanes.filter((lane) => lane.closed);
  if (!lanes.length) return;
  ctx.out("closed\nLANE	REASON	BY	TIME");
  for (const lane of lanes) {
    const { reason, by, at } = lane.closed;
    ctx.out(`${lane.id}	${reason}	${by}	${at}`);
  }
}
function findPid(cwd, processes, ctx) {
  let pid = "missing";
  if (existsSync19(cwd)) {
    try {
      pid = String(processes.find((p) => p.cwd === ctx.realpath(cwd))?.pid || "-");
    } catch {
    }
  }
  return pid;
}
function lastMessage2(last, ctx) {
  return last ? `${last.name} (${Math.max(0, Math.floor((ctx.now().getTime() - last.at.getTime()) / 6e4))}m)` : "-";
}
function warnMissingOrchestrators(c, ctx) {
  const active = c.lanes.filter((l) => !l.retired && !l.closed);
  for (const repo of new Set(active.filter((l) => l.repo).map((l) => l.repo))) {
    const lanes = active.filter((l) => l.repo === repo);
    if (lanes.length > 1 && !repoOrchestrator(c, repo)) {
      ctx.err(`warning: ${repo}: ${lanes.length} lanes, no repo-orch`);
    }
  }
}

// src/lanes/commands/who.ts
function humanRow(row) {
  const issue = row.issue ? `#${row.issue.number}` : "-";
  const notes = row.notes.length ? `; ${row.notes.join("; ")}` : "";
  const inbound = row.lastInbound ? `${row.lastInbound.name} (${row.lastInbound.ageMin}m)` : "-";
  const outbound = row.lastOutbound ? `${row.lastOutbound.name} (${row.lastOutbound.ageMin}m)` : "-";
  return `${row.lane} [${row.identity}] ${row.repo ?? "-"} ${issue} ${row.state} idle=${row.idleMinutes ?? "-"}m ctx=- pid=${row.pid ?? "-"} session=${row.sessionId ?? "-"} branch=${row.branch ?? "-"} cwd=${row.worktree ?? "-"} in=${inbound} out=${outbound} ${row.evidence.join(",")}${notes}`;
}
function humanSources(sources, ctx) {
  for (const [name, source] of Object.entries(sources)) {
    if (source.status !== "ok" || source.detail) ctx.out(`source: ${name} ${source.status}${source.detail ? ` \u2014 ${source.detail}` : ""}`);
  }
}
async function who(args, opts, c, root, ctx) {
  if (args.length) throw new UsageError("who takes no positional arguments");
  const selection = { repo: opts.repo, issue: opts.issue === void 0 ? void 0 : parseIssue(opts.issue) };
  const now = ctx.now();
  const input = await readRoster(c, root, ctx);
  const registry3 = indexRosterRegistry(input.register.events);
  const roster = buildRoster(input, now, registry3);
  const rows = filterRows(roster.rows, selection);
  const suggest = suggestTarget(roster.rows, { ...input, registry: registry3 }, selection, now);
  if (opts.json) ctx.out(JSON.stringify({ at: now.toISOString(), rows, sources: roster.sources, suggest }, null, 2));
  else {
    for (const row of rows) ctx.out(humanRow(row));
    humanSources(roster.sources, ctx);
    ctx.out(`suggest: ${suggest.target ?? "-"} [${suggest.rule}] ${suggest.reason}`);
  }
  return rows.length ? 0 : 1;
}

// src/lanes/commands/unacked.ts
import { statSync as statSync14 } from "node:fs";
import { join as join43 } from "node:path";
var ACK_MINUTES_DEFAULT = 30;
var ACK_LOOKBACK_HOURS_DEFAULT = 24;
var HUMAN_MESSAGE_LIMIT = 20;
function endpoints(token, known) {
  if (known.has(token)) return [token];
  const parts = token.split("-");
  const memo = /* @__PURE__ */ new Map();
  function split(start2) {
    if (start2 === parts.length) return [];
    if (memo.has(start2)) return memo.get(start2);
    for (let end = parts.length; end > start2; end--) {
      const id = parts.slice(start2, end).join("-");
      if (!known.has(id)) continue;
      const rest = split(end);
      if (rest === null) continue;
      const result2 = [id, ...rest];
      memo.set(start2, result2);
      return result2;
    }
    memo.set(start2, null);
    return null;
  }
  return split(0) ?? [token];
}
function directedMessages(messages2, lanes) {
  const reserved = /* @__PURE__ */ new Set(["", "ALL", "BCAST", lanes.broadcast, ...lanes.groups]);
  const known = /* @__PURE__ */ new Set([...lanes.rows.filter((r) => r.identity !== "message-only").map((r) => r.lane), ...messages2.map((m) => m.from), ...reserved]);
  const cache = /* @__PURE__ */ new Map();
  const recipients = (token) => {
    if (!cache.has(token)) cache.set(token, endpoints(token, known).filter((id) => !reserved.has(id)));
    return cache.get(token);
  };
  return messages2.filter((m) => !reserved.has(m.from)).map((message) => ({
    message,
    recipients: [...new Set(message.to.flatMap(recipients))].filter((id) => id !== message.from)
  }));
}
var pair = (from, to) => `${from}\0${to}`;
function lastReplies(directed) {
  const lastSent = /* @__PURE__ */ new Map();
  for (const { message, recipients } of directed) for (const to of recipients) {
    const key = pair(message.from, to);
    lastSent.set(key, Math.max(lastSent.get(key) ?? -Infinity, message.at.getTime()));
  }
  return lastSent;
}
function recipientState(row) {
  return { state: row?.state ?? "unknown", identity: row?.identity ?? "message-only", pid: row?.pid ?? null };
}
function pendingRow(message, to, age2, evidence) {
  return {
    name: message.name,
    from: message.from,
    to,
    topic: message.topic,
    ageMin: Math.floor(age2 / 6e4),
    state: (evidence.marker ?? -Infinity) > message.at.getTime() ? "read-no-reply" : "unread",
    recipient: recipientState(evidence.recipient)
  };
}
function classifyDirected(input) {
  const { directed, now, minutes, hours } = input;
  const lastSent = lastReplies(directed);
  const rows = [];
  const roster = new Map(input.lanes.rows.map((row) => [row.lane, row]));
  for (const { message, recipients } of directed) {
    const at = message.at.getTime();
    const age2 = now.getTime() - at;
    if (age2 < minutes * 6e4 || age2 > hours * 36e5) continue;
    for (const to of recipients) {
      if ((lastSent.get(pair(to, message.from)) ?? -Infinity) <= at) rows.push(pendingRow(message, to, age2, { marker: input.markers.get(to), recipient: roster.get(to) }));
    }
  }
  const timestamps = new Map(directed.map(({ message }) => [message.name, message.at.getTime()]));
  return rows.sort((a, b) => timestamps.get(a.name) - timestamps.get(b.name) || a.name.localeCompare(b.name) || a.to.localeCompare(b.to));
}
function readMarkers(dir, directed) {
  const markers = /* @__PURE__ */ new Map();
  for (const id of new Set(directed.flatMap((m) => m.recipients))) {
    try {
      const stat2 = statSync14(join43(dir, `${id}-inbox.marker`));
      if (!stat2.isFile()) throw new Error(`invalid inbox marker for ${id}`);
      markers.set(id, stat2.mtimeMs);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  return markers;
}
function humanRow2(row, markers) {
  const recipient2 = `${row.recipient.state}(${row.recipient.pid ?? "-"})`;
  return `${row.ageMin}m  ${row.from}->${row.to} ${row.topic} ${row.state} recipient=${recipient2}${markers.has(row.to) ? "" : " (no marker)"}`;
}
function recipientSummaries(rows) {
  const summaries = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const summary2 = summaries.get(row.to) ?? { recipient: row.to, state: row.recipient.state, unread: 0, readNoReply: 0, oldest: 0 };
    if (row.state === "unread") summary2.unread++;
    else summary2.readNoReply++;
    summary2.oldest = Math.max(summary2.oldest, row.ageMin);
    summaries.set(row.to, summary2);
  }
  return [...summaries.values()].sort((a, b) => b.oldest - a.oldest || a.recipient.localeCompare(b.recipient));
}
function humanReport(rows, markers, ctx) {
  for (const summary2 of recipientSummaries(rows)) {
    ctx.out(`recipient=${summary2.recipient} state=${summary2.state} unread=${summary2.unread} read-no-reply=${summary2.readNoReply} oldest=${summary2.oldest}m`);
  }
  for (const row of rows.slice(0, HUMAN_MESSAGE_LIMIT)) ctx.out(humanRow2(row, markers));
  if (rows.length > HUMAN_MESSAGE_LIMIT) ctx.out(`${rows.length - HUMAN_MESSAGE_LIMIT} message rows omitted; use --json to see all ${rows.length}.`);
}
function selectRecipients(rows, includeRetired) {
  const selected = includeRetired ? rows : rows.filter((row) => !["retired", "closed"].includes(row.recipient.state));
  return { rows: selected, excluded: { retired: rows.length - selected.length } };
}
async function unacked(args, opts, c, root, ctx) {
  if (args.length) throw new UsageError("unacked takes no positional arguments");
  const minutes = opts.minutes === void 0 ? c.messages.ackMinutes ?? ACK_MINUTES_DEFAULT : Number(opts.minutes);
  const hours = opts.hours === void 0 ? c.messages.ackLookbackHours ?? ACK_LOOKBACK_HOURS_DEFAULT : Number(opts.hours);
  const now = ctx.now();
  const input = await readRoster(c, root, ctx);
  if (input.sources.messages.status !== "ok") {
    ctx.err(`messages ${input.sources.messages.status}: ${input.sources.messages.detail ?? "unavailable"}`);
    return 2;
  }
  const roster = buildRoster(input, now);
  const lanes = { rows: roster.rows, groups: c.lanes.flatMap((l) => l.group ? [l.group] : []), broadcast: c.messages.broadcast };
  const directed = directedMessages(input.messages, lanes);
  const markers = readMarkers(expand(c.messages.dir, c, root, ctx.home), directed);
  const { rows, excluded } = selectRecipients(classifyDirected({ directed, markers, lanes, now, minutes, hours }), Boolean(opts["include-retired"]));
  if (opts.json) ctx.out(JSON.stringify({ at: now.toISOString(), minutes, hours, rows, excluded, sources: roster.sources }, null, 2));
  else {
    humanReport(rows, markers, ctx);
    humanSources(roster.sources, ctx);
  }
  return rows.length ? 0 : 1;
}

// src/lanes/commands/register.ts
import { statSync as statSync15 } from "node:fs";
import { resolve as resolve11 } from "node:path";
function explicitPid(value) {
  const pid = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(pid) || pid <= 0) throw new UsageError("--pid must be a positive integer");
  return pid;
}
async function registrationPid(value, ctx) {
  const pid = value === void 0 ? await ancestorChain(ctx) : explicitPid(value);
  if (pid === void 0) throw new Error("no pi process found among ancestors; pass --pid");
  if (!(ctx.pidAlive ?? pidAlive)(pid)) throw new Error(`pid ${pid} is not alive`);
  return pid;
}
async function registrationCwd(opts, pid, ctx) {
  let cwd = opts.cwd;
  if (cwd === void 0) {
    try {
      cwd = await processCwd2(ctx, pid);
    } catch {
    }
  }
  const canonical2 = ctx.realpath(resolve11(ctx.cwd, cwd ?? ctx.cwd));
  if (!statSync15(canonical2).isDirectory()) throw new Error(`not a directory: ${canonical2}`);
  return canonical2;
}
async function register(id, opts, root, ctx) {
  if (!validId(id)) throw new UsageError("invalid registration id");
  const pid = await registrationPid(opts.pid, ctx);
  const cwd = await registrationCwd(opts, pid, ctx);
  await registerSession(root, { id, pid, cwd }, ctx);
  ctx.out(`registered ${id} pid=${pid} cwd=${cwd}`);
  return 0;
}
function unregister(id, root, ctx) {
  unregisterSession(root, id, ctx);
  ctx.out(`unregistered ${id}`);
  return 0;
}

// src/lanes/main.ts
var HELP = `Usage: lanes [--dir root] <command> [options]
  adopt [--messages dir] [--coordinator ID] [--exclude-tty ttysNNN ...] [--inventory file] [--role ID=role ...] [--orchestrates ID=owner/repo,owner/repo ...] [--write]
  init [dir] [--repos-root p] [--coordinator ID] [--terminal backend] [--preapprove-mcp] [--approve-project-trust]
  add <ID> --repo owner/name [--issue n] [--goal text] [--group G] [--branch b] [--base ref] [--path clone]
    [--orchestrator ID | --orchestrator-id ID | --no-orchestrator]
  start <ID>|coordinator [--terminal backend] [--from-handoff ID|file]
  run <ID>|coordinator [--from-handoff ID|file]
  resume <ID> [--terminal backend]
  register <ID> [--cwd DIR] [--pid PID]
  unregister <ID>
  send <TO> <topic> [file|-] [-m text] [--from ID] [--direct] [--issue N|OWNER/REPO#N] [--force reason]
  who [--repo R] [--issue N|OWNER/REPO#N] [--json]
  unacked [--json] [--minutes N] [--hours N] [--include-retired]
  status [--all]
  messages prune [--dry-run] [--json] [--legacy [--legacy-age hours] [--apply]]
  idle-check [--minutes n]
  nudge <ID|coordinator> <text> [--terminal backend]
  resume-check
  green-prs [--new | --ack]
  reap [ID] [--minutes n] [--dry-run | --apply] [--handoff-to ID] [--json]
  handoff <ID> --to ID | --accept --from ID
  snooze <ID> --until ISO|+90m | --clear
  close <ID> [--reassign-to ID2] [--reason text] [--from ID] [--quit] [--keep-worktree]
Ops exits: 0 fire/OK, 1 nothing/missing, 2 usage/I/O/gh failure.
Send: 3 ownership refusal (with --issue); --force requires an explicit reason.
Nudge: 0 sent, 3 not sent, 4 tab/pane not found or print.
Terminal backends: auto, terminal-app, iterm, tmux, print. Auto falls back to print.
Resume handoff format: ${HANDOFF_FORMAT}
Reap work: an owned pi-phase run, a build/test descendant (dotnet/msbuild/vstest,
  node/npm/yarn/pnpm test/build, vitest/jest, python -m pytest/unittest, docker build,
  cargo or make), or >=50 ms descendant CPU over two samples ~1 second apart.
  CPU deltas require the same process in both samples; idle helpers are context only.
  Work classification precedes helper classification, including job logs/snapshots.
Close persists reason, author and ISO time in lanes.json even after worktree removal;
  an existing worktree still requires clone validation. Closed lanes are excluded
  from status/reap; status --all lists them separately with reason, author and time.
Legacy prune considers only regular, non-dot *.md files not owned by the bus backend.
  --legacy previews archiving files older than 24 hours; --legacy-age HOURS (>=24)
  changes the threshold. --apply archives (never deletes) into the configured prune
  archive, or archive/legacy/ without retention settings. Recent files, bus messages,
  backend state, directories and symlinks are untouched; normal prune is unchanged.
--preapprove-mcp trusts project MCP server definitions in explicitly added repositories.
--approve-project-trust passes --approve to pi in lanes-created worktrees (loads their .pi settings, extensions and
  project packages: code from the checked-out branch). Off by default; enable only for repositories you control.`;
var OPTIONS = {
  adopt: ["messages", "coordinator", "exclude-tty", "inventory", "role", "orchestrates", "write"],
  init: ["repos-root", "coordinator", "terminal", "preapprove-mcp", "approve-project-trust"],
  add: [
    "repo",
    "issue",
    "goal",
    "group",
    "branch",
    "base",
    "path",
    "orchestrator",
    "orchestrator-id",
    "no-orchestrator"
  ],
  run: ["from-handoff", "handoff-digest"],
  start: ["terminal", "from-handoff"],
  resume: ["terminal"],
  send: ["m", "from", "direct", "issue", "force"],
  who: ["repo", "issue", "json"],
  unacked: ["json", "minutes", "hours", "include-retired"],
  register: ["cwd", "pid"],
  unregister: [],
  status: ["all"],
  messages: ["dry-run", "json", "legacy", "legacy-age", "apply"],
  "idle-check": ["minutes"],
  nudge: ["terminal"],
  "resume-check": [],
  "green-prs": ["new", "ack"],
  handoff: ["to", "accept", "from"],
  reap: ["minutes", "dry-run", "json", "apply", "handoff-to"],
  snooze: ["until", "clear"],
  close: ["reassign-to", "reason", "from", "quit", "keep-worktree", "inactive", "json", "minutes", "dry-run", "apply", "handoff-to"]
};
var FLAGS = [
  "write",
  "preapprove-mcp",
  "approve-project-trust",
  "new",
  "ack",
  "quit",
  "keep-worktree",
  "dry-run",
  "json",
  "direct",
  "all",
  "no-orchestrator",
  "inactive",
  "clear",
  "apply",
  "accept",
  "legacy",
  "include-retired"
];
function parseOption(argv, i, opts) {
  const token = argv[i];
  const { equals, key } = optionName({ argv, index: i });
  if (FLAGS.includes(key)) {
    if (equals >= 0) throw new UsageError(`unknown option ${token}`);
    opts[key] = "true";
    return i;
  }
  if (equals < 0) requireValue({ argv, index: i });
  if (["exclude-tty", "role", "orchestrates"].includes(key)) return parseRepeated(argv, i, opts, equals);
  return parseSingleOption({ argv, index: i }, opts, { key, equals });
}
function parseSingleOption({ argv, index: i }, opts, { key, equals }) {
  const token = argv[i];
  if (Object.hasOwn(opts, key)) throw new UsageError(`duplicate option ${token}`);
  opts[key] = equals < 0 ? argv[++i] : token.slice(equals + 1);
  return i;
}
function parseRepeated(argv, i, opts, equals) {
  const { key } = optionName({ argv, index: i });
  const values = [equals < 0 ? argv[++i] : argv[i].slice(equals + 1)];
  if (key === "exclude-tty") i = consumeTtys({ argv, index: i, values });
  opts[key] = [opts[key], ...values].filter(Boolean).join(key === "orchestrates" ? ";" : ",");
  return i;
}
function consumeTtys({ argv, index: i, values }) {
  while (argv[i + 1] && /^ttys\d+$/.test(argv[i + 1])) values.push(argv[++i]);
  return i;
}
function requireValue({ argv, index }) {
  const value = argv[index + 1];
  if (value === void 0 || value.startsWith("--")) throw new UsageError(`missing value for ${argv[index]}`);
}
function parse(argv) {
  const positional = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--") || token === "-m") i = parseOption(argv, i, opts);
    else appendPositional({ argv, index: i }, positional);
  }
  return { positional, opts };
}
function validateInvocation({ command, positional, opts }) {
  if (!Object.hasOwn(OPTIONS, command)) throw new UsageError(HELP);
  validateOptions({ command, opts });
  const bounds = {
    adopt: [0, 0],
    init: [0, 1],
    add: [1, 1],
    run: [1, 1],
    start: [1, 1],
    resume: [1, 1],
    send: [2, 3],
    who: [0, 0],
    status: [0, 0],
    messages: [1, 1],
    register: [1, 1],
    unregister: [1, 1],
    unacked: [0, 0],
    "idle-check": [0, 0],
    nudge: [2, 2],
    "resume-check": [0, 0],
    "green-prs": [0, 0],
    handoff: [1, 1],
    reap: [0, 1],
    snooze: [1, 1],
    close: [opts.inactive ? 0 : 1, 1]
  };
  validateBounds(positional, bounds[command]);
  if (command === "messages" && positional[0] !== "prune") throw new UsageError(HELP);
  validateIntegerOption(opts.minutes, "minutes");
  validateIntegerOption(opts.hours, "hours");
}
function validateIntegerOption(value, option) {
  if (value === void 0) return;
  if (invalidMinutes(value)) {
    throw new UsageError(`--${option} must be a positive integer`);
  }
}
async function dispatch(input, env) {
  const { command, positional: args, opts } = input;
  const { c, root, ctx } = env;
  const handlers = {
    add: () => add(args[0], opts, c, root, ctx),
    start: () => startCommand(args[0], opts, env),
    run: () => runCommand(args[0], opts, env),
    resume: () => resume(args, opts, env),
    messages: () => messagesPrune(opts, c, root, ctx),
    send: () => send(args, opts, c, root, ctx),
    who: () => who(args, opts, c, root, ctx),
    unacked: () => unacked(args, opts, c, root, ctx),
    register: () => register(args[0], opts, root, ctx),
    unregister: () => unregister(args[0], root, ctx),
    "idle-check": () => idleCheck(opts, c, root, ctx),
    nudge: () => nudge(args[0], args[1], opts, c, root, ctx),
    "resume-check": () => resumeCheck(c, root, ctx),
    "green-prs": () => greenPrs(opts, c, root, ctx),
    handoff: () => handoff(args, opts, env),
    snooze: () => snooze2(args, opts, env),
    reap: () => reap(args, opts, env),
    close: () => closeCommand(input, env),
    status: () => status(c, root, ctx, Boolean(opts.all))
  };
  return await handlers[command]();
}
function closeCommand({ positional, opts }, env) {
  if (opts.inactive) return reap(positional, opts, env);
  return close(positional[0], opts, env.c, env.root, env.ctx);
}
function errorCode({ e, command }) {
  return e instanceof UsageError || [
    "idle-check",
    "nudge",
    "resume-check",
    "green-prs",
    "close",
    "reap",
    "snooze",
    "handoff",
    "unacked"
  ].includes(command) ? 2 : 1;
}
function isDryRun({ command, opts }) {
  if (opts["dry-run"]) return true;
  if (opts.apply) return false;
  return command === "reap" || command === "close" && Boolean(opts.inactive);
}
async function main(argv, ctx) {
  let command = "";
  try {
    if (argv.includes("--help") || argv.includes("-h")) {
      ctx.out(HELP);
      return 0;
    }
    const { positional, opts } = parse(argv);
    command = positional.shift() || "";
    const input = { command, positional, opts };
    validateInvocation(input);
    if (command === "init") return await init(positional, opts, ctx);
    if (command === "adopt") return await adopt(opts, ctx);
    const root = await findRoot(opts.dir, ctx);
    const c = loadConfig(root);
    const code = await dispatch(input, { c, root, ctx });
    if (code === 0 && !isDryRun(input)) rememberRoot(root, ctx);
    return code;
  } catch (e) {
    ctx.err(e.message);
    return errorCode({ e, command });
  }
}
function optionName({ argv, index }) {
  const token = argv[index];
  const equals = token.startsWith("--") ? token.indexOf("=") : -1;
  const key = token === "-m" ? "m" : token.slice(2, equals < 0 ? void 0 : equals);
  return { equals, key };
}
function validateOptions({ command, opts }) {
  for (const key of Object.keys(opts)) {
    if (key !== "dir" && !OPTIONS[command].includes(key)) throw new UsageError(`unknown option --${key}`);
  }
}
function invalidMinutes(minutes) {
  if (!/^\d+$/.test(minutes)) return true;
  return !Number.isSafeInteger(Number(minutes)) || Number(minutes) <= 0;
}
function validateBounds(args, bounds) {
  if (args.length < bounds[0] || args.length > bounds[1]) throw new UsageError(HELP);
}
function appendPositional({ argv, index }, positional) {
  const token = argv[index];
  if (token.startsWith("-") && token !== "-") throw new UsageError(`unknown option ${token}`);
  positional.push(token);
}

// src/lanes/cli.ts
if (process.argv[1] && realpathSync4(process.argv[1]) === fileURLToPath3(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2), realLanesCtx());
}
export {
  main
};
