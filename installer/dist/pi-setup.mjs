#!/usr/bin/env node
// pi-setup-source-sha256: 8d35a057e5df95f50b005ace2920735118f6a52f2a9c8a2d7326dc41e56c1bad
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// src/context.ts
var context_exports = {};
__export(context_exports, {
  realContext: () => realContext,
  realRun: () => realRun,
  realWhich: () => realWhich
});
import { execFile, spawn } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
function inherited(cmd, args, options) {
  return new Promise((resolve16) => {
    const child = spawn(cmd, args, { cwd: options.cwd, env: { ...process.env, ...options.env }, stdio: "inherit" });
    child.on("error", (error) => resolve16({ code: null, stdout: "", stderr: error.message, timedOut: false }));
    child.on("close", (code) => resolve16({ code, stdout: "", stderr: "", timedOut: false }));
  });
}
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
function realContext(repoDir2) {
  return {
    env: process.env,
    platform: process.platform,
    home: homedir(),
    cwd: process.cwd(),
    repoDir: repoDir2,
    nodePath: process.execPath,
    now: () => /* @__PURE__ */ new Date(),
    run: realRun,
    which: realWhich(process.env),
    stdinTTY: Boolean(process.stdin.isTTY),
    stdoutTTY: Boolean(process.stdout.isTTY),
    nodeVersion: process.version,
    out: (line) => process.stdout.write(`${line}
`),
    err: (line) => process.stderr.write(`${line}
`)
  };
}
var MAX_BUFFER, realRun;
var init_context = __esm({
  "src/context.ts"() {
    MAX_BUFFER = 16 * 1024 * 1024;
    realRun = (cmd, args, options = {}) => {
      if (options.inherit) return inherited(cmd, args, options);
      return new Promise((resolve16) => {
        const child = execFile(
          cmd,
          args,
          { cwd: options.cwd, env: { ...process.env, ...options.env }, timeout: options.timeoutMs, maxBuffer: MAX_BUFFER, encoding: "utf8" },
          (error, stdout2, stderr) => {
            const failure = error;
            const code = failure ? typeof failure.code === "number" ? failure.code : null : 0;
            resolve16({
              code,
              stdout: String(stdout2 ?? ""),
              stderr: failure && code === null && !stderr ? failure.message : String(stderr ?? ""),
              timedOut: Boolean(failure?.killed)
            });
          }
        );
        child.stdin?.end();
      });
    };
  }
});

// src/types.ts
var SetupError, PROVIDER_IDS, PROVIDER_LABELS, CANCEL;
var init_types = __esm({
  "src/types.ts"() {
    SetupError = class extends Error {
    };
    PROVIDER_IDS = ["anthropic", "openai-codex", "kimi-coding"];
    PROVIDER_LABELS = {
      anthropic: "Claude",
      "openai-codex": "ChatGPT",
      "kimi-coding": "Kimi"
    };
    CANCEL = /* @__PURE__ */ Symbol("pi-setup-cancel");
  }
});

// src/settings.ts
import { existsSync, readFileSync } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { resolve } from "node:path";
function readSettings(path2) {
  if (!existsSync(path2)) return {};
  let data;
  try {
    data = JSON.parse(readFileSync(path2, "utf8"));
  } catch (error) {
    throw new SetupError(`${path2}: ${error.message}`);
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new SetupError(`${path2}: expected a JSON object`);
  }
  const record3 = data;
  for (const key of ["githubUser", "reposRoot"]) {
    const value = record3[key];
    if (key in record3 && (typeof value !== "string" || !value.trim())) {
      throw new SetupError(`${path2}: ${key} must be a nonempty string`);
    }
  }
  return record3;
}
function validLogin(login) {
  return LOGIN.test(login);
}
function expandHome(value, home = homedir2()) {
  if (value === "~") return home;
  return value.startsWith("~/") ? `${home}/${value.slice(2)}` : value;
}
function normalizeRoot(value, home, base) {
  const root = resolve(base, expandHome(value, home));
  if (FORBIDDEN_ROOT.test(root)) {
    throw new SetupError("Repositories root must be a single-line path without quotes, $, backticks or backslashes.");
  }
  return root;
}
function resolveSettings(input) {
  const savedUser = typeof input.saved.githubUser === "string" ? input.saved.githubUser : "";
  const savedRoot2 = typeof input.saved.reposRoot === "string" ? input.saved.reposRoot : "";
  const picked = pick([
    [input.flagUser, "flag"],
    [savedUser, "saved"],
    [input.detectedUser ?? "", "detected"]
  ]);
  const placeholder = !picked[0] && input.readOnly === true;
  const [githubUser, userSource] = placeholder ? [PLACEHOLDER_LOGIN, "placeholder"] : picked;
  if (!placeholder && !githubUser) throw new SetupError("Cannot determine GitHub login; pass --user <login> (or authenticate gh).");
  if (!placeholder && !validLogin(githubUser)) throw new SetupError("Invalid GitHub login; pass --user <login>.");
  const [rawRoot, rootSource] = pick([
    [input.flagRoot, "flag"],
    [savedRoot2, "saved"],
    [input.scanRoot ?? "", "scan"],
    [`${input.home}/repos`, "default"]
  ]);
  const reposRoot = normalizeRoot(rawRoot, input.home, input.repoDir);
  const warnings = /\s/.test(reposRoot) ? [`Repositories root contains a space (${reposRoot}); shell scripts in bin/ may not quote it.`] : [];
  if (placeholder) warnings.push(`No GitHub login found, so names show ${PLACEHOLDER_LOGIN}; pass --user <login> to see the final names.`);
  return { githubUser, reposRoot, userSource, rootSource, warnings };
}
function pick(choices) {
  return choices.find(([value]) => value) ?? ["", choices[choices.length - 1][1]];
}
function render(buf, settings3) {
  const text4 = buf.toString("utf8").split("{{GITHUB_USER}}").join(settings3.githubUser).split("{{REPOS_ROOT}}").join(settings3.reposRoot);
  return Buffer.from(text4, "utf8");
}
function hasTokens(buf) {
  return buf.includes("{{GITHUB_USER}}") || buf.includes("{{REPOS_ROOT}}");
}
function mergeUserJson(existing, settings3) {
  return { ...existing, githubUser: settings3.githubUser, reposRoot: settings3.reposRoot };
}
function deepEqual(a2, b) {
  return JSON.stringify(canonical(a2)) === JSON.stringify(canonical(b));
}
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([x], [y2]) => x < y2 ? -1 : 1).map(([k, v]) => [k, canonical(v)]));
  }
  return value;
}
function packageSource(value) {
  if (typeof value === "string") return value;
  return typeof value === "object" && value !== null && "source" in value && typeof value.source === "string" ? value.source : "";
}
function undo(data, op) {
  if (op.op === "set") {
    if (!(op.key in data) || !deepEqual(data[op.key], op.after)) return false;
    if (op.before.present) data[op.key] = op.before.value;
    else delete data[op.key];
    return true;
  }
  return undoArray(data, op);
}
function undoArray(data, op) {
  const list = data[op.key];
  if (!Array.isArray(list)) return true;
  if (op.op === "array-replace") {
    const at2 = list.findIndex((v) => deepEqual(v, op.after));
    if (at2 >= 0) list.splice(at2, 1, op.before);
    return true;
  }
  const at = list.findIndex((v) => deepEqual(v, op.value));
  if (at >= 0) list.splice(at, 1);
  if (op.keyCreated && list.length === 0) delete data[op.key];
  return true;
}
var LOGIN, FORBIDDEN_ROOT, PLACEHOLDER_LOGIN;
var init_settings = __esm({
  "src/settings.ts"() {
    init_types();
    LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
    FORBIDDEN_ROOT = /[\n\r\0"'$`\\]/;
    PLACEHOLDER_LOGIN = "<you>";
  }
});

// src/lanes-wizard.ts
import { existsSync as existsSync2 } from "node:fs";
import { isAbsolute, join as join2 } from "node:path";
async function collectLanes(p, input) {
  let dir = input.dir;
  if (!dir) {
    const initial = join2(input.reposRoot, ".lanes");
    const answer = await p.select({ message: "Workspace folder", initial, options: [
      { value: initial, label: initial, hint: existsSync2(join2(initial, "lanes.json")) ? "existing" : "new" },
      { value: "other", label: "Other\u2026" }
    ] });
    if (p.isCancel(answer)) return CANCEL;
    if (answer === "other") {
      const path2 = await p.text({ message: "Workspace folder (absolute or ~/)", validate: (v) => isAbsolute(expandHome(v, input.home)) ? void 0 : "Use an absolute path or ~/" });
      if (p.isCancel(path2)) return CANCEL;
      dir = expandHome(path2, input.home);
    } else dir = answer;
  }
  const repos2 = await p.multiselect({ message: "Repositories for lanes", initial: [], options: input.checkouts.map((c2) => ({ value: c2.path, label: c2.repo, hint: c2.path })) });
  if (p.isCancel(repos2)) return CANCEL;
  if (!repos2.length) {
    p.note("No repositories selected.");
    return CANCEL;
  }
  const ids = new Set(input.existingIdsFor?.(dir) ?? input.existingIds);
  const lanes = [];
  for (const path2 of repos2) {
    const checkout = input.checkouts.find((c2) => c2.path === path2);
    const issues = await input.issues(checkout.repo);
    let issue;
    if (issues?.length) {
      const answer = await p.select({ message: `Work for ${checkout.repo}`, initial: "goal", options: [
        ...[...issues].sort((a2, b) => Number(b.mine) - Number(a2.mine)).slice(0, 15).map((i2) => ({ value: String(i2.number), label: `#${i2.number} ${i2.title}`.slice(0, 60) })),
        { value: "goal", label: "Type a goal\u2026" },
        { value: "skip", label: "Skip this repository" }
      ] });
      if (p.isCancel(answer)) return CANCEL;
      if (answer === "skip") continue;
      if (answer !== "goal") issue = Number(answer);
    } else p.note(`No issues available for ${checkout.repo}; type a goal instead.`);
    let goal;
    if (!issue) {
      const answer = await p.text({ message: `Goal for ${checkout.repo}`, validate: (v) => v.trim() ? void 0 : "Required" });
      if (p.isCancel(answer)) return CANCEL;
      goal = answer.trim();
    }
    let n3 = 1;
    while (ids.has(`L${n3}`)) n3++;
    const id = `L${n3}`;
    ids.add(id);
    lanes.push({ ...checkout, id, ...issue ? { issue } : { goal } });
  }
  if (!lanes.length) {
    p.note("No lanes selected.");
    return CANCEL;
  }
  p.note([`Folder: ${dir}`, ...lanes.map((l2) => `${l2.id}  ${l2.repo}  ${l2.issue ? `issue #${l2.issue}` : `goal: ${l2.goal}`}`), `Worktrees: ${join2(input.reposRoot, ".worktrees")}`].join("\n"), "Preview");
  const confirmed = await p.confirm({ message: "Create these lanes?", initial: true });
  return !p.isCancel(confirmed) && confirmed === true ? { dir, lanes } : CANCEL;
}
var init_lanes_wizard = __esm({
  "src/lanes-wizard.ts"() {
    init_settings();
    init_types();
  }
});

// src/repos-scan.ts
import { existsSync as existsSync3, readdirSync, readFileSync as readFileSync2, statSync as statSync2 } from "node:fs";
import { dirname, join as join3 } from "node:path";
function originUrl(gitDir) {
  try {
    const config = readFileSync2(join3(gitDir, "config"), "utf8");
    const section = /\[remote "origin"\]([^[]*)/.exec(config)?.[1] ?? "";
    return /^\s*url\s*=\s*(.+)$/m.exec(section)?.[1].trim() ?? "";
  } catch {
    return "";
  }
}
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function isCheckout(dir) {
  return existsSync3(join3(dir, ".git"));
}
function scoreCandidate(path2, owners, options) {
  const names = owners.filter(Boolean).map(escapeRegExp);
  const owned2 = names.length ? new RegExp(`[:/](${names.join("|")})/`, "i") : void 0;
  const list = (dir) => {
    try {
      return readdirSync(dir).filter((name) => !SKIP.has(name)).slice(0, options.maxChildren);
    } catch {
      return [];
    }
  };
  const points = (dir) => {
    const git3 = join3(dir, ".git");
    return 1 + (owned2 && statSync2(git3).isDirectory() && owned2.test(originUrl(git3)) ? 1 : 0);
  };
  let score = 0;
  let budget = options.maxChildren * 4;
  for (const name of list(path2)) {
    if (options.expired()) break;
    const child = join3(path2, name);
    if (isCheckout(child)) {
      score += points(child);
      continue;
    }
    for (const grand of list(child)) {
      if (options.expired() || budget-- <= 0) break;
      if (isCheckout(join3(child, grand))) score += points(join3(child, grand));
    }
  }
  return score;
}
function scanRoots(candidates, owners, options) {
  const deadline = options.now() + (options.deadlineMs ?? 1500);
  const expired = () => options.now() > deadline;
  const seen = /* @__PURE__ */ new Set();
  const scored = [];
  for (const path2 of candidates) {
    if (seen.has(path2) || expired()) continue;
    seen.add(path2);
    scored.push({ path: path2, score: scoreCandidate(path2, owners, { maxChildren: options.maxChildren ?? 500, expired }) });
  }
  return scored.filter((c2) => c2.score > 0).sort((a2, b) => b.score - a2.score).slice(0, 3);
}
async function candidateRoots(ctx) {
  const list = [];
  const common = await ctx.run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: ctx.repoDir,
    timeoutMs: 3e3
  });
  if (common.code === 0 && common.stdout.trim()) list.push(dirname(dirname(dirname(common.stdout.trim()))));
  list.push(...NAMES.map((n3) => join3(ctx.home, n3)));
  if (ctx.platform === "darwin") {
    let volumes = [];
    try {
      volumes = readdirSync("/Volumes");
    } catch {
      volumes = [];
    }
    for (const volume of volumes) list.push(...NAMES.map((n3) => join3("/Volumes", volume, n3)));
  }
  return list;
}
function listCheckouts(root, max = 60) {
  const list = (dir) => {
    try {
      return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name);
    } catch {
      return [];
    }
  };
  const found = [];
  const add2 = (path2) => {
    const match = /[:/]([^/:]+)\/([^/]+?)(?:\.git)?\/?$/.exec(originUrl(join3(path2, ".git")));
    const repo = match ? `${match[1]}/${match[2]}` : "";
    if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) found.push({ repo, path: path2 });
  };
  for (const name of list(root)) {
    if (found.length >= max) break;
    const path2 = join3(root, name);
    if (isCheckout(path2)) add2(path2);
    else for (const child of list(path2)) {
      if (found.length >= max) break;
      if (isCheckout(join3(path2, child))) add2(join3(path2, child));
    }
  }
  return found;
}
var NAMES, SKIP;
var init_repos_scan = __esm({
  "src/repos-scan.ts"() {
    NAMES = ["repos", "src", "code", "dev", "projects", "git", "work", "source"];
    SKIP = /* @__PURE__ */ new Set(["Library", "node_modules", ".Trash"]);
  }
});

// src/lanes/names.ts
import { join as join4, resolve as resolve2 } from "node:path";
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
  const k = tokens.findIndex((t2) => t2 === "to" || t2 === "from");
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
  return join4(piAgentDir, "sessions", `--${resolve2(cwd).replace(/^[/\\]/, "").replace(/[/\\:]/g, "-")}--`);
}
var ID, validNewId, validId, validRecipientId, validTopic, slug;
var init_names = __esm({
  "src/lanes/names.ts"() {
    ID = "(?:[A-Z][A-Z0-9]*[a-z]?|[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)+)";
    validNewId = (s) => s.length <= 32 && /^(?:[A-Z][A-Z0-9]*[a-z]?|R-[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*)$/.test(s);
    validId = (s) => s.length <= 32 && new RegExp(`^${ID}$`).test(s);
    validRecipientId = (s) => s.length <= 32 && /^[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*$/i.test(s);
    validTopic = (s) => /^[a-z0-9][a-z0-9-]{0,47}$/.test(s);
    slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32).replace(/-$/, "") || "task";
  }
});

// src/lanes/config.ts
import { existsSync as existsSync4, linkSync, mkdirSync, readFileSync as readFileSync3, realpathSync, renameSync, rmSync, statSync as statSync3, writeFileSync } from "node:fs";
import { basename, dirname as dirname2, isAbsolute as isAbsolute2, join as join5, relative, resolve as resolve3, sep } from "node:path";
import { homedir as homedir3 } from "node:os";
import { randomUUID } from "node:crypto";
function defaults(root, home, reposRoot) {
  if (!reposRoot) {
    try {
      reposRoot = JSON.parse(readFileSync3(join5(home, ".pi/agent/user.json"), "utf8")).reposRoot;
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
  const path2 = join5(dirname2(templatesDir), "defaults.json");
  let text4;
  try {
    text4 = readFileSync3(path2, "utf8");
  } catch {
    return false;
  }
  try {
    const value = JSON.parse(text4);
    if (typeof value?.launch?.preapproveMcp !== "boolean") throw new Error("invalid launch.preapproveMcp");
    return value.launch.preapproveMcp;
  } catch (e) {
    throw new UsageError(`invalid lanes defaults: ${e.message}`);
  }
}
function validate(value, root = process.cwd(), home = homedir3()) {
  const c2 = value;
  const require2 = (ok, key) => {
    if (!ok) throw new UsageError(`invalid ${key}`);
  };
  const text4 = (v) => typeof v === "string" && v.length > 0;
  require2(c2 && typeof c2 === "object", "config");
  require2(c2.version === 1, "version (expected 1)");
  for (const key of ["reposRoot", "worktreesDir", "baseBranch"]) require2(text4(c2[key]), key);
  require2(c2.repos && typeof c2.repos === "object" && !Array.isArray(c2.repos) && Object.values(c2.repos).every(text4), "repos");
  require2(c2.messages && text4(c2.messages.dir), "messages.dir");
  require2(c2.messages && typeof c2.messages.broadcast === "string" && validId(c2.messages.broadcast), "messages.broadcast");
  require2(c2.messages.ackMinutes === void 0 || Number.isInteger(c2.messages.ackMinutes) && c2.messages.ackMinutes > 0, "messages.ackMinutes");
  require2(c2.messages.ackLookbackHours === void 0 || Number.isInteger(c2.messages.ackLookbackHours) && c2.messages.ackLookbackHours > 0, "messages.ackLookbackHours");
  if (c2.messages.retention !== void 0) {
    const r2 = c2.messages.retention;
    require2(r2 && typeof r2 === "object" && !Array.isArray(r2), "messages.retention");
    require2(["keep", "archive", "delete"].includes(r2.mode), "messages.retention.mode");
    require2(Number.isInteger(r2.maxAgeDays) && r2.maxAgeDays >= 1, "messages.retention.maxAgeDays");
    require2(r2.archiveDir === void 0 || text4(r2.archiveDir), "messages.retention.archiveDir");
    require2(r2.archiveMaxAgeDays === null || Number.isInteger(r2.archiveMaxAgeDays) && r2.archiveMaxAgeDays >= 1, "messages.retention.archiveMaxAgeDays");
    require2(typeof r2.keepUnread === "boolean", "messages.retention.keepUnread");
    require2(typeof r2.auto === "boolean", "messages.retention.auto");
    archiveDir(c2, root, home);
  }
  const reservedIds = ["all", c2.messages.broadcast.toLowerCase()];
  require2(c2.coordinator && typeof c2.coordinator.id === "string" && validId(c2.coordinator.id) && !reservedIds.includes(c2.coordinator.id.toLowerCase()), "coordinator.id");
  require2(text4(c2.coordinator.cwd), "coordinator.cwd");
  require2(text4(c2.coordinator.prompt), "coordinator.prompt");
  if (c2.coordinator.maxRunning === void 0) c2.coordinator.maxRunning = 6;
  require2(Number.isInteger(c2.coordinator.maxRunning) && c2.coordinator.maxRunning > 0, "coordinator.maxRunning");
  require2(c2.terminal && BACKENDS.includes(c2.terminal.backend), "terminal.backend");
  require2(c2.launch && text4(c2.launch.wrapper), "launch.wrapper");
  require2(typeof c2.launch.preapproveMcp === "boolean", "launch.preapproveMcp");
  require2(c2.launch.approveProjectTrust === void 0 || typeof c2.launch.approveProjectTrust === "boolean", "launch.approveProjectTrust");
  require2(c2.launch.coordinatorModel === void 0 || text4(c2.launch.coordinatorModel), "launch.coordinatorModel");
  require2(c2.launch.laneModel === void 0 || text4(c2.launch.laneModel), "launch.laneModel");
  require2(Array.isArray(c2.launch.unsetEnv) && c2.launch.unsetEnv.every((s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s)), "launch.unsetEnv");
  if (c2.idle !== void 0) require2(c2.idle && Number.isInteger(c2.idle.minutes) && c2.idle.minutes > 0, "idle.minutes");
  if (c2.github !== void 0) {
    require2(c2.github && Array.isArray(c2.github.repos) && c2.github.repos.every((r2) => typeof r2 === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(r2)), "github.repos");
    require2(typeof c2.github.author === "string" && /^@?[A-Za-z0-9-]+$/.test(c2.github.author), "github.author");
    require2(Array.isArray(c2.github.excludeLabels) && c2.github.excludeLabels.every(text4), "github.excludeLabels");
  }
  require2(Array.isArray(c2.lanes), "lanes");
  const ids = /* @__PURE__ */ new Set([c2.coordinator.id.toLowerCase(), ...reservedIds]);
  for (const [i2, lane] of c2.lanes.entries()) {
    const key = `lanes.${i2}`;
    require2(lane && typeof lane.id === "string" && validId(lane.id) && !ids.has(lane.id.toLowerCase()), `${key}.id`);
    ids.add(lane.id.toLowerCase());
    require2(absentCwdIdentity(lane, lane.repo) || typeof lane.repo === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(lane.repo), `${key}.repo`);
    require2(absentCwdIdentity(lane, lane.branch) || text4(lane.branch), `${key}.branch`);
    require2(text4(lane.prompt), `${key}.prompt`);
    require2(text4(lane.worktree) && !/[\\/]/.test(lane.worktree) && ![".", ".."].includes(lane.worktree), `${key}.worktree`);
    require2(lane.group === null || typeof lane.group === "string" && validId(lane.group) && !["ALL", c2.messages.broadcast].includes(lane.group), `${key}.group`);
    require2(lane.issue === void 0 || Number.isInteger(lane.issue) && lane.issue > 0, `${key}.issue`);
    require2(lane.goal === void 0 || text4(lane.goal), `${key}.goal`);
    require2(lane.model === void 0 || text4(lane.model), `${key}.model`);
    validateHierarchyFields(lane, c2, key);
  }
  validateHierarchy(c2, root, home);
}
function requireField(ok, key) {
  if (!ok) throw new UsageError(`invalid ${key}`);
}
function absentCwdIdentity(lane, value) {
  return lane.cwd !== void 0 && value === void 0;
}
function validParent(lane, c2) {
  if (lane.parent === void 0 || lane.parent === c2.coordinator.id) return true;
  return c2.lanes.some((parent) => parent.id === lane.parent && (lane.retired || !parent.retired));
}
function validOrchestratorParent(lane, c2) {
  if (lane.role !== "repo-orch") return true;
  return lane.parent === void 0 || lane.parent === c2.coordinator.id;
}
function validateHierarchyFields(lane, c2, key) {
  requireField(lane.role === void 0 || ["lane", "repo-orch", "sub-orch"].includes(lane.role), `${key}.role`);
  requireField(lane.orchestrates === void 0 || lane.role === "repo-orch" && Array.isArray(lane.orchestrates) && lane.orchestrates.every(validRepo), `${key}.orchestrates`);
  requireField(lane.retired === void 0 || typeof lane.retired === "boolean", `${key}.retired`);
  requireField(validStateFile(lane.stateFile), `${key}.stateFile`);
  requireField(validClosed(lane.closed), `${key}.closed`);
  requireField(lane.cwd === void 0 || typeof lane.cwd === "string" && isAbsolute2(lane.cwd), `${key}.cwd`);
  requireField(validParent(lane, c2), `${key}.parent`);
  requireField(validOrchestratorParent(lane, c2), `${key}.parent`);
}
function validClosed(value) {
  return value === void 0 || value !== null && typeof value === "object" && typeof value.reason === "string" && typeof value.by === "string" && validId(value.by) && typeof value.at === "string" && Number.isFinite(Date.parse(value.at));
}
function validStateFile(value) {
  return value === void 0 || typeof value === "string" && value.length > 0;
}
function validateHierarchy(c2, root, home) {
  const active = c2.lanes.filter((l2) => !l2.retired);
  requireField(new Set(active.map((l2) => laneDir(l2, c2, root, { home }))).size === active.length, "duplicate worktree");
  const repos2 = active.flatMap(orchestratedRepos).map((repo) => repo.toLowerCase());
  requireField(new Set(repos2).size === repos2.length, "duplicate repo-orch");
  for (const lane of active) validateParentChain(lane, c2);
}
function validateParentChain(lane, c2) {
  const seen = /* @__PURE__ */ new Set([lane.id]);
  let parent = effectiveParent(lane, c2);
  while (parent !== c2.coordinator.id) {
    requireField(!seen.has(parent), "parent cycle");
    seen.add(parent);
    const next = c2.lanes.find((l2) => l2.id === parent);
    requireField(next, "parent");
    parent = effectiveParent(next, c2);
  }
}
function expand(value, c2, root, home, base = root) {
  let out = value;
  for (let n3 = 0; n3 < 8; n3++) {
    const next = out.replace(/\$\{(root|reposRoot|worktreesDir)\}/g, (_, key) => key === "root" ? root : c2[key]);
    if (next === out) break;
    out = next;
  }
  if (/\$\{/.test(out)) throw new UsageError(`invalid path expansion: ${value}`);
  if (out === "~" || out.startsWith("~/")) out = join5(home, out.slice(2));
  return isAbsolute2(out) ? resolve3(out) : resolve3(base, out);
}
function laneDir(lane, c2, root, ctx) {
  return lane.cwd ?? join5(expand(c2.worktreesDir, c2, root, ctx.home), lane.worktree);
}
function physicalPath(path2) {
  if (existsSync4(path2)) return realpathSync(path2);
  const parent = dirname2(path2);
  return parent === path2 ? path2 : join5(physicalPath(parent), basename(path2));
}
function archiveBelow(dir, destination) {
  const path2 = relative(dir, destination);
  return path2 !== "" && path2 !== ".." && !path2.startsWith(`..${sep}`) && !isAbsolute2(path2) && path2.split(sep)[0] !== "status";
}
function archiveDir(c2, root, home) {
  try {
    const value = c2.messages.retention?.archiveDir ?? "archive";
    const dir = expand(c2.messages.dir, c2, root, home);
    const destination = expand(value, c2, root, home, dir);
    if (value.split(/[\\/]/).includes("..") || !archiveBelow(dir, destination) || !archiveBelow(physicalPath(dir), physicalPath(destination))) {
      throw new Error("must be below messages.dir and outside status/");
    }
    return destination;
  } catch (e) {
    throw new UsageError(`invalid messages.retention.archiveDir: ${e.message}`);
  }
}
function upwardRoot(start2) {
  for (let at = resolve3(start2); ; at = dirname2(at)) {
    if (existsSync4(join5(at, "lanes.json"))) return at;
    if (dirname2(at) === at) return;
  }
}
async function mainCheckoutRoot({ cwd, env, run: run2 }) {
  try {
    const r2 = await run2("git", ["rev-parse", "--is-inside-work-tree", "--path-format=absolute", "--git-common-dir"], { cwd, env, timeoutMs: 3e3 });
    if (r2.code !== 0 || r2.timedOut) return;
    const inside2 = /^true\r?\n/.exec(r2.stdout);
    if (!inside2) return;
    const common = r2.stdout.slice(inside2[0].length).replace(/\r?\n$/, "");
    if (isAbsolute2(common) && basename(common) === ".git") return upwardRoot(dirname2(common));
  } catch {
  }
}
function savedRoot(home) {
  try {
    const path2 = defaultDirPath(home);
    if (!statSync3(path2).isFile()) return;
    const root = readFileSync3(path2, "utf8").replace(/\n$/, "");
    if (isAbsolute2(root) && statSync3(join5(root, "lanes.json")).isFile()) return root;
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
  const path2 = defaultDirPath(ctx.home);
  if (replace ? savedRoot(ctx.home) === root : existsSync4(path2)) return;
  const tmp = join5(dirname2(path2), `.default-dir-${randomUUID()}.tmp`);
  try {
    mkdirSync(dirname2(path2), { recursive: true });
    writeFileSync(tmp, `${root}
`, { flag: "wx", mode: 384 });
    if (replace) renameSync(tmp, path2);
    else linkSync(tmp, path2);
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
  let c2;
  try {
    c2 = JSON.parse(readFileSync3(join5(root, "lanes.json"), "utf8"));
  } catch (e) {
    throw new UsageError(`invalid lanes.json: ${e.message}`);
  }
  validate(c2, root);
  return c2;
}
function saveConfig(root, c2) {
  validate(c2, root);
  const tmp = join5(root, `.lanes-${randomUUID()}.tmp`);
  writeFileSync(tmp, `${JSON.stringify(c2, null, 2)}
`, { flag: "wx" });
  renameSync(tmp, join5(root, "lanes.json"));
}
function validRepo(value) {
  return typeof value === "string" && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value) && !value.split("/").some((part) => [".", ".."].includes(part));
}
function orchestratedRepos(lane) {
  return lane.role === "repo-orch" ? [...new Set([lane.repo, ...lane.orchestrates ?? []].filter((repo) => Boolean(repo)))] : [];
}
function repoOrchestrator(c2, repo) {
  return repo ? c2.lanes.find((l2) => !l2.retired && orchestratedRepos(l2).some((r2) => r2.toLowerCase() === repo.toLowerCase())) : void 0;
}
function effectiveParent(lane, c2) {
  return lane.parent ?? (lane.role === "repo-orch" ? c2.coordinator.id : repoOrchestrator(c2, lane.repo)?.id ?? c2.coordinator.id);
}
function laneTree(c2, all = false) {
  const lanes = c2.lanes.filter((l2) => all || !l2.retired);
  const rows = [];
  const visit = (parent, depth) => {
    for (const lane of lanes.filter((l2) => effectiveParent(l2, c2) === parent)) {
      rows.push({ lane, depth });
      visit(lane.id, depth + 1);
    }
  };
  visit(c2.coordinator.id, 0);
  return rows;
}
var BACKENDS, UsageError, defaultDirPath;
var init_config = __esm({
  "src/lanes/config.ts"() {
    init_names();
    BACKENDS = ["auto", "terminal-app", "iterm", "tmux", "print"];
    UsageError = class extends Error {
    };
    defaultDirPath = (home) => join5(home, ".local/share/pi-setup/lanes/default-dir");
  }
});

// src/lanes/reap/files.ts
import { mkdirSync as mkdirSync2, readFileSync as readFileSync4, readdirSync as readdirSync2, renameSync as renameSync2, statSync as statSync4, writeFileSync as writeFileSync2 } from "node:fs";
import { randomUUID as randomUUID2 } from "node:crypto";
import { dirname as dirname3, join as join6 } from "node:path";
function optionalText(path2) {
  try {
    return readFileSync4(path2, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return void 0;
    throw new Error(`cannot read ${path2}`);
  }
}
function jsonFiles(dir) {
  let names;
  try {
    names = readdirSync2(dir);
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw new Error(`cannot read ${dir}`);
  }
  return names.filter((n3) => n3.endsWith(".json")).map((n3) => {
    try {
      const value = JSON.parse(readFileSync4(join6(dir, n3), "utf8"));
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
      return value;
    } catch {
      throw new Error(`cannot read ${join6(dir, n3)}`);
    }
  });
}
function mtime(path2) {
  return statSync4(path2).mtimeMs;
}
function atomicJson(path2, value) {
  mkdirSync2(dirname3(path2), { recursive: true });
  const tmp = `${path2}.${randomUUID2()}.tmp`;
  writeFileSync2(tmp, `${JSON.stringify(value, null, 2)}
`, { flag: "wx" });
  renameSync2(tmp, path2);
}
var init_files = __esm({
  "src/lanes/reap/files.ts"() {
  }
});

// src/lanes/reap/tree.ts
import { createHash } from "node:crypto";
import { lstatSync, readFileSync as readFileSync5, readlinkSync } from "node:fs";
import { isAbsolute as isAbsolute3, relative as relative2, resolve as resolve4 } from "node:path";
function changedPaths(status2) {
  const records = status2.split("\0");
  const paths = [];
  for (let i2 = 0; i2 < records.length; i2++) {
    const record3 = records[i2];
    if (!record3) continue;
    if (!/^[ MADRCU?!]{2} /.test(record3)) throw new Error("git status paths unknown");
    paths.push(record3.slice(3));
    if (/[RC]/.test(record3.slice(0, 2))) paths.push(renameSource(records[++i2]));
  }
  return [...new Set(paths)].sort();
}
function renameSource(path2) {
  if (!path2) throw new Error("git rename source unknown");
  return path2;
}
function below(cwd, path2) {
  const full = resolve4(cwd, path2);
  const rel = relative2(cwd, full);
  if (!rel) throw new Error("git path outside worktree");
  if (rel.startsWith("..") || isAbsolute3(rel)) throw new Error("git path outside worktree");
  return full;
}
function contents(path2) {
  let stat2;
  try {
    stat2 = lstatSync(path2);
  } catch (e) {
    if (e.code === "ENOENT") return "<missing>";
    throw e;
  }
  if (stat2.isSymbolicLink()) return `symlink:${readlinkSync(path2)}`;
  if (!stat2.isFile()) throw new Error("dirty directory/submodule contents unknown");
  return Buffer.concat([Buffer.from(`mode:${stat2.mode}:`), readFileSync5(path2)]);
}
function treeDigest(input) {
  const hash = createHash("sha256").update(input.status).update(input.diff);
  for (const path2 of input.paths) hash.update(JSON.stringify(path2)).update(contents(below(input.cwd, path2)));
  return hash.digest("hex");
}
function commitList(text4) {
  const commits = text4.trim().split(/\s+/).filter(Boolean);
  if (!commits.every((sha2) => /^[a-f0-9]{40,64}$/.test(sha2))) throw new Error("unpushed commits unknown");
  return commits;
}
var init_tree = __esm({
  "src/lanes/reap/tree.ts"() {
  }
});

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
var init_git = __esm({
  "src/lanes/reap/git.ts"() {
    init_tree();
  }
});

// src/lanes/reap/foreground.ts
function processTable(text4) {
  const rows = [];
  for (const line of text4.split("\n").filter((l2) => l2.trim())) {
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
function expectedForeground(pid, pgid, text4) {
  const rows = processTable(text4);
  if (!rows) return false;
  const table = new Map(rows.map((row) => [row.pid, row]));
  const pi = table.get(pid);
  if (pi?.pgid !== pgid) return false;
  if (!/^(?:\S*\/)?pi(?:\s|$)/.test(pi.command)) return false;
  const parents = ancestors(pid, table);
  return rows.filter((row) => row.pgid === pgid).every((row) => parents.has(row.pid) || ancestors(row.pid, table).has(pid));
}
var init_foreground = __esm({
  "src/lanes/reap/foreground.ts"() {
  }
});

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
  const check3 = command.replace(/^# pi-jobs [^:]*:\s*/, "");
  if (workCommand(check3)) return "work";
  return helperKind(check3);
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
  const lines2 = ps.stdout.trim().split("\n").filter(Boolean);
  if (lines2.length > 2e4) throw new Error("process descendants inventory too large");
  return lines2.map(parseSample);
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
  const result3 = await ctx.run(phase, ["status"], { timeoutMs: 4e3 });
  if (result3.code !== 0 || result3.timedOut) throw new Error("pi-phase status unknown");
  return result3.stdout.split("\n").some((line) => {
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
var init_work = __esm({
  "src/lanes/reap/work.ts"() {
  }
});

// src/lanes/reap/process.ts
import { readFileSync as readFileSync6 } from "node:fs";
import { join as join7, normalize } from "node:path";
function absolute(ctx, path2) {
  return normalize(ctx.realpath(path2));
}
function requireProbe(result3, message) {
  if (result3.code !== 0 || result3.timedOut) throw new Error(message);
}
async function processCwd(ctx, pid) {
  if (ctx.readCwd) return canonicalCwd(ctx, await ctx.readCwd(pid));
  const token = String(pid);
  const probe = ctx.platform === "darwin" ? await ctx.run("lsof", ["-a", "-p", token, "-d", "cwd", "-Fn"], { timeoutMs: 4e3 }) : await ctx.run("readlink", [`/proc/${token}/cwd`], { timeoutMs: 4e3 });
  requireProbe(probe, "pi cwd unknown");
  const cwd = ctx.platform === "darwin" ? probe.stdout.split("\n").find((l2) => l2.startsWith("n"))?.slice(1) : probe.stdout.trim();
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
  const files2 = await ctx.run("lsof", ["-p", String(s.pid), "-Fn"], { timeoutMs: 4e3 });
  requireProbe(files2, "open files unknown");
  const jobs = files2.stdout.split("\n").filter((l2) => l2.startsWith("n" + join7(ctx.piAgentDir, "jobs") + "/"));
  for (const path2 of jobs) {
    const header2 = readFileSync6(path2.slice(1), "utf8").split("\n", 1)[0];
    const kind = commandKind(header2);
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
var init_process = __esm({
  "src/lanes/reap/process.ts"() {
    init_foreground();
    init_work();
  }
});

// src/lanes/processes.ts
async function runningPi(ctx) {
  const result3 = await ctx.run("pgrep", ["-x", "pi"], { timeoutMs: 1e4 });
  if (result3.code !== 0) return [];
  const found = [];
  for (const token of result3.stdout.trim().split(/\s+/)) {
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
function piPids(text4) {
  const pids = [];
  let ok = true;
  for (const line of text4.split("\n").filter((s) => s.trim())) {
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
    const result3 = await ctx.run("ps", ["-axo", "pid=,comm="], { timeoutMs: 2e3 });
    if (result3.timedOut || result3.code !== 0) return { ok: false, procs: [] };
    const parsed = piPids(result3.stdout);
    const checked = await probeInBatches(parsed.pids, (pid) => checkedProcess(ctx, pid));
    return { ok: parsed.ok && checked.every((p) => p.ok), procs: checked.map(({ pid, cwd }) => ({ pid, cwd })) };
  } catch {
    return { ok: false, procs: [] };
  }
}
async function checkedCwd(ctx, pid) {
  if (ctx.readCwd) return ctx.readCwd(pid);
  const r2 = ctx.platform === "darwin" ? await ctx.run("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], { timeoutMs: 2e3 }) : await ctx.run("readlink", [`/proc/${pid}/cwd`], { timeoutMs: 2e3 });
  if (r2.code !== 0 || r2.timedOut) return void 0;
  return ctx.platform === "darwin" ? r2.stdout.split("\n").find((s) => s.startsWith("n"))?.slice(1) : r2.stdout.trim();
}
async function ttyOf(ctx, pid) {
  const r2 = await ctx.run("ps", ["-o", "tty=", "-p", String(pid)], { timeoutMs: 1e4 });
  const tty = r2.stdout.trim();
  return r2.code === 0 && /^[A-Za-z0-9/]+$/.test(tty) ? tty : void 0;
}
async function processCwd2(ctx, pid) {
  if (ctx.readCwd) return ctx.readCwd(pid);
  const r2 = ctx.platform === "darwin" ? await ctx.run("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], { timeoutMs: 1e4 }) : await ctx.run("readlink", [`/proc/${pid}/cwd`], { timeoutMs: 1e4 });
  if (r2.code !== 0 || r2.timedOut) return void 0;
  return ctx.platform === "darwin" ? r2.stdout.split("\n").find((s) => s.startsWith("n"))?.slice(1) : r2.stdout.trim();
}
async function foregroundPi(ctx, tty, pid, cwd) {
  if (!/^[A-Za-z0-9/]+$/.test(tty)) return false;
  const r2 = await ctx.run("ps", ["-t", tty, "-o", "pid=,stat=,comm="], { timeoutMs: 1e4 });
  const matches = r2.code === 0 && !r2.timedOut && r2.stdout.split("\n").some((line) => {
    const m2 = /^\s*(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(line);
    return m2 && Number(m2[1]) === pid && m2[2].includes("+") && m2[3].split("/").at(-1) === "pi";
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
  const r2 = await ctx.run("ps", ["-A", "-o", "pid=,ppid=,command="], { timeoutMs: 1e4 });
  if (r2.code !== 0) throw new Error("cannot inspect process descendants");
  const rows = r2.stdout.split("\n").flatMap((line) => {
    const m2 = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line);
    return m2 ? [{ pid: Number(m2[1]), parent: Number(m2[2]), command: m2[3] }] : [];
  });
  const ids = /* @__PURE__ */ new Set([rootPid]);
  for (let changed = true; changed; ) {
    changed = false;
    for (const row of rows) if (ids.has(row.parent) && !ids.has(row.pid)) {
      ids.add(row.pid);
      changed = true;
    }
  }
  return rows.filter((r3) => r3.pid !== rootPid && ids.has(r3.pid)).map((r3) => r3.command);
}
function ancestorRows(text4) {
  const rows = /* @__PURE__ */ new Map();
  for (const line of text4.split("\n")) {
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
    const result3 = await ctx.run("ps", ["-A", "-o", "pid=,ppid=,comm="], { timeoutMs: 1e4 });
    if (result3.code !== 0 || result3.timedOut) return void 0;
    return nearestPi(ancestorRows(result3.stdout), startPid);
  } catch {
    return void 0;
  }
}
async function alive(ctx, pid) {
  return (await ctx.run("ps", ["-p", String(pid)], { timeoutMs: 1e4 })).code === 0;
}
var init_processes = __esm({
  "src/lanes/processes.ts"() {
  }
});

// src/lanes/sessions.ts
import { closeSync, openSync, readSync, readdirSync as readdirSync3, statSync as statSync5 } from "node:fs";
import { join as join8 } from "node:path";
function laneTarget(id, c2, root, ctx) {
  const coordinator = id === "coordinator" || id === c2.coordinator.id;
  const lane = c2.lanes.find((l2) => l2.id === id);
  if (!coordinator && !lane) throw new Error(`lane not found: ${id}`);
  const cwd = coordinator ? expand(c2.coordinator.cwd, c2, root, ctx.home) : laneDir(lane, c2, root, ctx);
  return { id: coordinator ? c2.coordinator.id : id, cwd, coordinator, lane };
}
function isChildSession(path2) {
  try {
    const fd = openSync(path2, "r");
    try {
      const bytes = Buffer.alloc(16 * 1024);
      const n3 = readSync(fd, bytes, 0, bytes.length, 0);
      const end = bytes.subarray(0, n3).indexOf(10);
      const header2 = JSON.parse(bytes.toString("utf8", 0, end < 0 ? n3 : end));
      return header2?.type === "session" && Boolean(header2.parentSession);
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
    for (const name of readdirSync3(dir)) {
      const path2 = join8(dir, name);
      const st = statSync5(path2);
      if (!st.isFile() || st.mtimeMs <= latest) continue;
      if (!mainOnly || !isChildSession(path2)) latest = st.mtimeMs;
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
var init_sessions = __esm({
  "src/lanes/sessions.ts"() {
    init_config();
    init_names();
    init_processes();
  }
});

// src/lanes/reap/session-scan.ts
import { createReadStream, statSync as statSync6 } from "node:fs";
import { createInterface } from "node:readline";
async function scanSession(path2, consume, limits = { bytes: 256 * 1024 * 1024, milliseconds: 5e3 }) {
  if (statSync6(path2).size > limits.bytes) throw new Error(INCOMPLETE);
  const input = createReadStream(path2, { end: limits.bytes - 1 });
  const lines2 = createInterface({ input, crlfDelay: Infinity });
  const deadline = performance.now() + limits.milliseconds;
  const timer = setTimeout(() => input.destroy(new Error(INCOMPLETE)), limits.milliseconds);
  try {
    for await (const line of lines2) {
      if (performance.now() >= deadline) throw new Error(INCOMPLETE);
      if (line.trim()) consume(line);
    }
    if (performance.now() >= deadline) throw new Error(INCOMPLETE);
    if (statSync6(path2).size > input.bytesRead) throw new Error(INCOMPLETE);
  } finally {
    clearTimeout(timer);
    lines2.close();
    input.destroy();
  }
}
var INCOMPLETE;
var init_session_scan = __esm({
  "src/lanes/reap/session-scan.ts"() {
    INCOMPLETE = "session scan incomplete";
  }
});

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
  const record3 = resultRecord(message);
  const ended = completion(work, record3);
  if (message.toolName !== "Agent") return;
  if (message.isError || ended) work.launches.delete(message.toolCallId);
  else if (work.launches.has(message.toolCallId)) work.launches.set(message.toolCallId, record3.id ?? work.launches.get(message.toolCallId));
}
function terminal(status2) {
  return typeof status2 === "string" && /^(done|completed|success|steered|failed|error|aborted|stopped|killed|cancell?ed|ended|wrapped up)\b/i.test(status2.trim());
}
function completion(work, record3) {
  if (!record3 || !terminal(record3.status)) return false;
  const id = record3.agentId ?? record3.id;
  if (typeof id === "string" && id) settle(work, id);
  return true;
}
function settle(work, id) {
  for (const [call, agent] of work.launches) if (agent === id) work.launches.delete(call);
}
function notificationRecord(block2) {
  const id = /<(?:task-id|agent-id)>([^<]+)<\/(?:task-id|agent-id)>/.exec(block2)?.[1];
  return { id: id && decode(id), status: /<status>([^<]+)<\/status>/.exec(block2)?.[1] };
}
function foldSubagentWork(work, message) {
  calls(work, message);
  result(work, message);
  if (message.customType !== "subagent-notification") return;
  completion(work, message.details);
  for (const block2 of text(message.content).matchAll(/<task-notification>([\s\S]*?)<\/task-notification>/g)) completion(work, notificationRecord(block2[1]));
}
var decode;
var init_subagent_completions = __esm({
  "src/lanes/reap/subagent-completions.ts"() {
    decode = (value) => value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  }
});

// src/lanes/reap/session-work.ts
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
function pendingCall(pending2, part, s) {
  if (part.type !== "toolCall") return;
  if (workTool(part.name)) pending2.set(part.id, part.name);
  if (part.name === "job_watch") watch(part.arguments?.command, s);
}
function toolCalls(pending2, message, s) {
  if (message.role !== "assistant" || !Array.isArray(message.content)) return;
  for (const part of message.content) pendingCall(pending2, part, s);
}
function toolResult(pending2, message, s) {
  if (message.role !== "toolResult") return;
  pending2.delete(message.toolCallId);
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
  const pending2 = /* @__PURE__ */ new Map();
  const agents = { launches: /* @__PURE__ */ new Map() };
  try {
    await scanSession(s.sessionFile, (line) => {
      const entry2 = JSON.parse(line);
      const message = entry2.type === "message" ? entry2.message : entry2;
      foldJobs(jobs, message);
      completions(jobs, message);
      toolCalls(pending2, message, s);
      toolResult(pending2, message, s);
      foldSubagentWork(agents, message);
    });
  } catch (error) {
    s.asks.push(error.message === "session scan incomplete" ? "session scan incomplete" : "session work history malformed");
    return;
  }
  if (agents.launches.size) s.asks.push("subagent launched without completion");
  for (const tool of pending2.values()) {
    if (tool === "job_watch") (s.helpers ??= []).push("watch");
    else s.keeps.push(`${tool} tool call pending`);
  }
  for (const job of jobs.values()) runningJob(job, s, ctx);
}
var JOB_TOOLS;
var init_session_work = __esm({
  "src/lanes/reap/session-work.ts"() {
    init_session_scan();
    init_work();
    init_subagent_completions();
    JOB_TOOLS = /* @__PURE__ */ new Set(["job_start", "job_watch", "job_list", "job_output", "job_kill"]);
  }
});

// src/lanes/reap/session.ts
import { readFileSync as readFileSync7, readdirSync as readdirSync4 } from "node:fs";
import { isAbsolute as isAbsolute4, join as join9 } from "node:path";
function sameProcess(value, s, ctx) {
  if (value.pid !== s.pid) return false;
  return !value.cwd || absolute(ctx, value.cwd) === s.cwd;
}
function leaseFor(s, ctx) {
  const leases2 = jsonFiles(join9(ctx.piAgentDir, "issue-work/sessions")).filter((l2) => l2.cwd && sameProcess(l2, s, ctx));
  if (!leases2.length) return void 0;
  const good = leases2.filter((l2) => l2.procStart === s.procStart);
  if (good.length !== 1) throw new Error("lease/process start mismatch");
  return good[0];
}
function heartbeatFor(s, ctx) {
  const beats = jsonFiles(join9(ctx.home, ".pi/orch/heartbeats")).filter((h2) => sameProcess(h2, s, ctx));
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
  const names = readdirSync4(dir).filter((n3) => n3.endsWith(".jsonl") && n3.includes(identity2.sessionId));
  return names.length === 1 ? join9(dir, names[0]) : void 0;
}
function checkFile(s, dir, ctx) {
  if (!s.sessionId || !s.sessionFile) throw new Error("session file unknown");
  if (!isAbsolute4(s.sessionFile)) throw new Error("session file unknown");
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
    readdirSync4(dir);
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
  const header2 = JSON.parse(readFileSync7(file, "utf8").split("\n")[0]);
  if (!validHeader(header2)) throw new Error("session identity unknown");
  if (header2.cwd && absolute(ctx, header2.cwd) !== cwd) throw new Error("signals disagree: session cwd");
  return header2.id;
}
function validHeader(header2) {
  return header2.type === "session" && typeof header2.id === "string" && !!header2.id;
}
function newestSession(dir) {
  const files2 = readdirSync4(dir).filter((n3) => n3.endsWith(".jsonl")).map((n3) => join9(dir, n3));
  files2.sort((a2, b) => mtime(b) - mtime(a2) || a2.localeCompare(b));
  const first = files2.findIndex((file) => !isChildSession(file));
  if (first < 0) throw new Error("session file unknown");
  const latest = mtime(files2[first]);
  for (let i2 = first + 1; i2 < files2.length && mtime(files2[i2]) === latest; i2++) {
    if (!isChildSession(files2[i2])) throw new Error("conflict: equally new sessions");
  }
  return files2[first];
}
function checkIdentity(lease, beat) {
  if (!lease || !beat?.sessionId) return;
  if (beat.sessionId !== lease.sessionId) throw new Error("signals disagree: session identity");
}
var init_session = __esm({
  "src/lanes/reap/session.ts"() {
    init_names();
    init_sessions();
    init_files();
    init_process();
    init_session_work();
  }
});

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
function closedLine(to, reason, now) {
  return `closed${to ? ` reassigned-to ${to}` : ""} at ${now.toISOString()}${reason ? ` reason "${clean(reason)}"` : ""}`;
}
var clean;
var init_status_line = __esm({
  "src/lanes/status-line.ts"() {
    clean = (text4) => text4.replace(/"/g, "'").replace(/\s+/g, " ").trim();
  }
});

// src/lanes/reap/inbox.ts
import { existsSync as existsSync5, readFileSync as readFileSync8, readdirSync as readdirSync5, statSync as statSync7 } from "node:fs";
import { join as join10 } from "node:path";
function validMarker(time, now) {
  return Number.isFinite(time) && time > 0 && time <= now;
}
function markerTime(s, root, dir, now) {
  const times = [];
  const canonical3 = join10(dir, `${s.id}-inbox.marker`);
  if (existsSync5(canonical3)) times.push(statSync7(canonical3).mtimeMs);
  const watcher = join10(root, ".state", `inbox-${s.id}.marker`);
  if (existsSync5(watcher)) {
    const value = readFileSync8(watcher, "utf8").trim();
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
  if (options.since === void 0 || statSync7(join10(options.dir, name)).mtimeMs <= options.since) return;
  if (!message) s.asks.push("message name ambiguous (token match)");
  s.unread.push(name);
}
function inboxAndStatus(s, env) {
  const { c: c2, root, ctx, lane } = env;
  const dir = expand(c2.messages.dir, c2, root, ctx.home);
  const marker = markerTime(s, root, dir, ctx.now().getTime());
  const since = marker ?? s.lastWrite;
  const ids = [
    s.id,
    ...s.inboxAliases ?? [],
    ...ctx.env.INBOX_ALIASES?.split(",") ?? [],
    c2.messages.broadcast,
    "ALL",
    lane.group
  ].filter((id) => Boolean(id));
  for (const name of existsSync5(dir) ? readdirSync5(dir) : []) checkMessage(name, s, { dir, ids, since });
  s.keeps.push(...s.unread.map(() => "unread inbox"));
  if (pendingWithoutWatch(s, marker)) s.asks.push("pending inbound; inbox marker and watch evidence missing");
  s.status = optionalText(join10(dir, "status", `${s.id}.status`));
  if (suppressed(s.status?.trim(), ctx.now())) s.keeps.push("declared wait until future");
}
var init_inbox = __esm({
  "src/lanes/reap/inbox.ts"() {
    init_config();
    init_names();
    init_status_line();
    init_files();
  }
});

// src/lanes/reap/subagents.ts
import { join as join11 } from "node:path";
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
  const statuses = jsonFiles(join11(ctx.piAgentDir, "context-budget/status"));
  if (statuses.some((status2) => owned(status2, s) && fresh(status2, ctx.now().getTime()))) s.keeps.push("subagent running");
}
var init_subagents = __esm({
  "src/lanes/reap/subagents.ts"() {
    init_files();
    init_subagent_completions();
  }
});

// src/lanes/reap/local-claims.ts
import { readdirSync as readdirSync6 } from "node:fs";
import { join as join12, relative as relative3 } from "node:path";
function statusFiles(base) {
  const dirs = [base];
  const files2 = [];
  let scanned = 0;
  while (dirs.length) {
    const dir = dirs.pop();
    let entries;
    try {
      entries = readdirSync6(dir, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    scanned += entries.length;
    if (scanned > 1e4) throw new Error(`local claim scan exceeds limit: ${base}`);
    for (const entry2 of entries) {
      if (entry2.isDirectory()) dirs.push(join12(dir, entry2.name));
      else if (entry2.isFile() && entry2.name === "status.md") files2.push(join12(dir, entry2.name));
    }
  }
  return files2;
}
function field(text4, name) {
  return new RegExp(`^\\*\\*${name}:\\*\\*\\s*(.+)$`, "mi").exec(text4)?.[1].trim().replace(/^`|`$/g, "");
}
function exactOwner(text4, s, lane) {
  if (field(text4, "Session") === s.sessionId || field(text4, "SessionId") === s.sessionId) return true;
  if ([field(text4, "Cwd"), field(text4, "Worktree")].includes(s.cwd)) return true;
  const repo = field(text4, "Repo");
  if (repo && repo.toLowerCase() !== lane.repo?.toLowerCase()) return false;
  return Boolean(lane.branch && field(text4, "Branch") === lane.branch);
}
function issueOwner(text4, path2, lane, base) {
  if (!lane.repo || !lane.issue) return false;
  const issue = field(text4, "Issue");
  const ref = `${lane.repo}#${lane.issue}`.toLowerCase();
  if (issue?.toLowerCase() === ref) return true;
  if (field(text4, "Repo")?.toLowerCase() === lane.repo.toLowerCase() && issue === `#${lane.issue}`) return true;
  return relative3(base, path2).toLowerCase() === `${lane.repo}/${lane.issue}/status.md`.toLowerCase();
}
function localClaims(s, env) {
  const bases = [.../* @__PURE__ */ new Set([env.root, s.cwd])].map((root) => join12(root, ".ai-work/issue-work"));
  for (const base of bases) for (const path2 of statusFiles(base)) {
    const text4 = optionalText(path2);
    if (field(text4, "State")?.toLowerCase() !== "in-progress") continue;
    if (exactOwner(text4, s, env.lane) || issueOwner(text4, path2, env.lane, base)) s.keeps.push("in-progress local claim");
    else if (!field(text4, "Repo") || field(text4, "Repo")?.toLowerCase() === env.lane.repo?.toLowerCase()) {
      s.asks.push("local claim ownership unknown");
    }
  }
}
var init_local_claims = __esm({
  "src/lanes/reap/local-claims.ts"() {
    init_files();
  }
});

// src/lanes/reap/ownership.ts
import { join as join13 } from "node:path";
function registry(text4) {
  const folded = /* @__PURE__ */ new Map();
  for (const line of text4.split("\n").filter((l2) => l2.trim())) {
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
  for (const name of ["NOW.md", "WATCHES.md"]) if (pattern.test(optionalText(join13(env.root, "coordinator", name)) || "")) s.asks.push(`named in ${name}`);
}
function assigned(task, s) {
  return [s.sessionId, s.id].includes(task.assignee) || task.assignee?.sessionId === s.sessionId;
}
function openTask(task) {
  return ["claimed", "blocked", "ready"].includes(task.state || task.status);
}
function orchestration(s, env) {
  const { ctx } = env;
  for (const task of jsonFiles(join13(ctx.home, ".pi/orch/tasks"))) if (assigned(task, s) && openTask(task)) s.asks.push("assigned pi-orch task requires handoff");
}
function claimMapsToLane(claim, s, lane) {
  if (lane.repo && claim.repo.toLowerCase() !== lane.repo.toLowerCase()) return false;
  return claim.sessionId === s.sessionId || claim.cwd === s.cwd || claim.worktree === s.cwd || Boolean(claim.branch && claim.branch === lane.branch);
}
async function claimsAndOwnership(s, env) {
  const text4 = optionalText(join13(env.ctx.piAgentDir, "issue-work/registry.jsonl"));
  const claims = registry(text4 || "").filter((claim) => claimMapsToLane(claim, s, env.lane));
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
var init_ownership = __esm({
  "src/lanes/reap/ownership.ts"() {
    init_subagents();
    init_local_claims();
    init_files();
  }
});

// src/lanes/reap/signals.ts
import { join as join14 } from "node:path";
function snooze(s, env) {
  const text4 = optionalText(join14(env.root, ".state/snooze", s.id));
  if (text4 === void 0) return;
  const until2 = Date.parse(text4.trim());
  if (!Number.isFinite(until2)) throw new Error("cannot read snooze");
  if (until2 > env.ctx.now().getTime()) s.keeps.push("snoozed");
}
function idle(s, env) {
  if (env.ctx.now().getTime() - s.lastWrite < env.minutes * 6e4) {
    s.keeps.push(`recent write (< ${env.minutes} minutes)`);
  }
}
async function collect(env) {
  const { c: c2, lane, root, ctx } = env;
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
function worktreePath({ lane, c: c2, root, ctx }) {
  const path2 = laneDir(lane, c2, root, ctx);
  try {
    return absolute(ctx, path2);
  } catch (error) {
    if (error.code === "ENOENT") throw new Error(`worktree gone: ${path2}`);
    throw error;
  }
}
function callerProtection({ ctx, lane, c: c2 }) {
  const id = ctx.env.PI_ORCH_ID;
  if (lane.id === id) return "caller";
  const caller = c2.lanes.find((l2) => l2.id === id);
  if (caller && effectiveParent(caller, c2) === lane.id) return "caller's parent";
  return void 0;
}
var init_signals = __esm({
  "src/lanes/reap/signals.ts"() {
    init_config();
    init_files();
    init_git();
    init_process();
    init_session();
    init_inbox();
    init_ownership();
  }
});

// src/lanes/backend.ts
import { mkdirSync as mkdirSync3, readdirSync as readdirSync7, readFileSync as readFileSync9, renameSync as renameSync3, statSync as statSync8, writeFileSync as writeFileSync3 } from "node:fs";
import { randomUUID as randomUUID3 } from "node:crypto";
import { join as join15 } from "node:path";
function addressed2(m2, id) {
  return m2.to.some((to) => to === id || `-${to}-`.includes(`-${id}-`));
}
function backendFor(config, ctx, root) {
  return new FileBackend(expand(config.messages.dir, config, root, ctx.home), ctx.now, config.messages.broadcast);
}
var FileBackend;
var init_backend = __esm({
  "src/lanes/backend.ts"() {
    init_config();
    init_names();
    FileBackend = class {
      name = "file";
      dir;
      now;
      broadcast;
      constructor(dir, now, broadcast = "ALL") {
        this.dir = dir;
        this.now = now;
        this.broadcast = broadcast;
      }
      async send(m2) {
        if (!validId(m2.from) || !validRecipientId(m2.to) || !validTopic(m2.topic)) throw new Error("invalid message name");
        mkdirSync3(this.dir, { recursive: true });
        const at = this.now();
        for (let i2 = 1; ; i2++) {
          const name = messageName(m2.from, m2.to, m2.topic, at, i2);
          const path2 = join15(this.dir, name);
          try {
            writeFileSync3(path2, m2.body, { flag: "wx" });
            return { name, from: m2.from, to: [m2.to], topic: m2.topic, at, path: path2 };
          } catch (e) {
            if (e.code !== "EEXIST") throw e;
          }
        }
      }
      async postPassive(m2) {
        if (!validTopic(m2.topic)) throw new Error("invalid message name");
        mkdirSync3(this.dir, { recursive: true });
        const at = this.now();
        for (let i2 = 1; ; i2++) {
          const name = messageName("", "BCAST", m2.topic, at, i2).replace(/^-to-/, "");
          const path2 = join15(this.dir, name);
          try {
            writeFileSync3(path2, m2.body, { flag: "wx" });
            return { name, from: "", to: ["BCAST"], topic: m2.topic, at, path: path2 };
          } catch (e) {
            if (e.code !== "EEXIST") throw e;
          }
        }
      }
      async list(filter = {}) {
        let names;
        try {
          names = readdirSync7(this.dir);
        } catch (e) {
          if (e.code === "ENOENT") return [];
          throw e;
        }
        const messages2 = [];
        for (const name of names) {
          const parsed = parseMessageName(name);
          if (!parsed) continue;
          const stat2 = statSync8(join15(this.dir, name));
          if (!stat2.isFile()) continue;
          const ref = { name, ...parsed, at: stat2.mtime };
          if (filter.from !== void 0 && ref.from !== filter.from) continue;
          if (filter.to !== void 0 && !addressed2(ref, filter.to)) continue;
          messages2.push(ref);
        }
        return messages2.sort((a2, b) => b.at.getTime() - a2.at.getTime() || b.name.localeCompare(a2.name)).slice(0, filter.limit);
      }
      async inbox(lane, opts = {}) {
        const recipients = [lane, "ALL", this.broadcast, ...opts.groups || [], ...opts.aliases || []];
        return (await this.list()).filter((m2) => ![lane, ...opts.aliases || []].includes(m2.from) && recipients.some((id) => addressed2(m2, id)));
      }
      async setStatus(lane, line) {
        if (!validId(lane)) throw new Error("invalid lane id");
        const dir = join15(this.dir, "status");
        mkdirSync3(dir, { recursive: true });
        const tmp = join15(dir, `.${lane}-${randomUUID3()}.tmp`);
        writeFileSync3(tmp, `${line}
`, { flag: "wx" });
        renameSync3(tmp, join15(dir, `${lane}.status`));
      }
      async unread(lane, opts = {}) {
        if (!validId(lane)) throw new Error("invalid lane id");
        let since;
        try {
          since = statSync8(join15(this.dir, `${lane}-inbox.marker`)).mtimeMs;
        } catch (e) {
          if (e.code === "ENOENT") return void 0;
          throw e;
        }
        return (await this.inbox(lane, opts)).filter((m2) => m2.at.getTime() > since);
      }
      async status(lane) {
        if (!validId(lane)) throw new Error("invalid lane id");
        try {
          return readFileSync9(join15(this.dir, "status", `${lane}.status`), "utf8").split(/\r?\n/)[0];
        } catch (e) {
          if (e.code === "ENOENT") return void 0;
          throw e;
        }
      }
    };
  }
});

// src/lanes/reap/handoff.ts
import { createHash as createHash2 } from "node:crypto";
import { mkdirSync as mkdirSync4, writeFileSync as writeFileSync4 } from "node:fs";
import { join as join16 } from "node:path";
function fingerprint(s) {
  return createHash2("sha256").update(JSON.stringify(s)).digest("hex");
}
function packPath(env) {
  return join16(env.root, ".state/handoffs", env.lane.id);
}
function readPack(env) {
  const text4 = optionalText(join16(packPath(env), "handoff.json"));
  if (text4 === void 0) return void 0;
  const value = JSON.parse(text4);
  if (!validPack(value, env.lane.id)) throw new Error("invalid handoff pack");
  return value;
}
async function recipient(env, to) {
  const { c: c2, lane, root, ctx } = env;
  const target = c2.lanes.find((l2) => l2.id === to && !l2.retired);
  validateRecipient({ to, target }, env);
  const cwd = recipientCwd(env, target);
  if ((await processIds(ctx, absolute(ctx, cwd))).length !== 1) {
    throw new UsageError("handoff recipient is not live or has shared cwd");
  }
}
async function prepare(env, to, s) {
  const { c: c2, lane, root, ctx } = env;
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
  const notes = ["NOW.md", "WATCHES.md", "STATE.md"].map((n3) => `## ${n3}
${optionalText(join16(root, "coordinator", n3)) || "unknown/not present"}`).join("\n\n");
  writeFileSync4(join16(dir, "HANDOFF.md"), [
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
  atomicJson(join16(dir, "handoff.json"), pack);
  const message = await backendFor(c2, ctx, root).send({
    from: c2.coordinator.id,
    to,
    topic: "handoff-request",
    body: `Review ${join16(dir, "HANDOFF.md")} and ${join16(dir, "handoff.json")}. Explicitly accept with: lanes handoff ${lane.id} --accept --from ${to}. This transfers next-action and pending acknowledgement ownership; it does not complete claims.`
  });
  pack.requestMessage = message.name;
  atomicJson(join16(dir, "handoff.json"), pack);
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
  atomicJson(join16(packPath(env), "handoff.json"), pack);
  return pack;
}
function handoffRecipient(lane, c2, override) {
  return override || effectiveParent(lane, c2);
}
function recipientCwd(env, target) {
  const { c: c2, root, ctx } = env;
  return target ? laneDir(target, c2, root, ctx) : expand(c2.coordinator.cwd, c2, root, ctx.home);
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
var init_handoff = __esm({
  "src/lanes/reap/handoff.ts"() {
    init_backend();
    init_config();
    init_files();
    init_process();
    init_signals();
  }
});

// src/lanes/commands/handoff.ts
import { join as join17, relative as relative4 } from "node:path";
async function handoff(args, opts, env) {
  const { c: c2, root, ctx } = env;
  const lane = activeLane(args, c2);
  const minutes2 = c2.idle?.minutes ?? 75;
  if (opts.accept) {
    validateAcceptance(opts);
    await accept({ c: c2, lane, root, ctx, minutes: minutes2 }, opts.from);
    ctx.out(`accepted handoff ${lane.id} by ${opts.from}`);
    return 0;
  }
  if (opts.from) throw new UsageError("--from requires --accept");
  const s = await collect({ c: c2, lane, root, ctx, minutes: minutes2 });
  const pack = await prepare({ c: c2, lane, root, ctx, minutes: minutes2 }, handoffRecipient(lane, c2, opts.to), s);
  atomicJson(join17(root, ".state/reap-plan.json"), { at: ctx.now().toISOString(), rows: [{
    id: lane.id,
    verdict: "handoff",
    pack: relative4(root, packPath({ root, lane })),
    signals: s
  }] });
  ctx.out(`handoff ${pack.id}: ${packPath({ root, lane })}`);
  return 0;
}
function activeLane(args, c2) {
  const lane = c2.lanes.find((l2) => l2.id === args[0] && !l2.retired);
  if (args.length !== 1 || !lane) throw new UsageError("handoff requires an active lane ID");
  return lane;
}
function validateAcceptance(opts) {
  if (!opts.from || opts.to) throw new UsageError("handoff --accept requires --from ID and no --to");
}
var init_handoff2 = __esm({
  "src/lanes/commands/handoff.ts"() {
    init_config();
    init_files();
    init_signals();
    init_handoff();
  }
});

// src/lanes/reap/summary.ts
import { existsSync as existsSync6, readdirSync as readdirSync8 } from "node:fs";
import { join as join18 } from "node:path";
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
  const result3 = [];
  const dir = expand(env.c.messages.dir, env.c, env.root, env.ctx.home);
  const names = existsSync6(dir) ? readdirSync8(dir).filter((name) => name.endsWith(".md") && !parseMessageName(name)) : [];
  if (names.length) result3.push({ label: "Unparseable messages", names });
  const text4 = optionalText(join18(env.ctx.piAgentDir, "issue-work/registry.jsonl"));
  try {
    const foreign2 = registry(text4 ?? "").filter((claim) => !mapped(claim, signals, env));
    if (foreign2.length) result3.push({ label: "Foreign claims", names: foreign2.map((claim) => `${claim.repo}#${claim.issue}`) });
  } catch {
    result3.push({ label: "Claim summary unavailable", names: ["cannot read issue-work registry"] });
  }
  return result3;
}
var init_summary = __esm({
  "src/lanes/reap/summary.ts"() {
    init_config();
    init_names();
    init_files();
    init_ownership();
  }
});

// src/lanes/terminal.ts
import { join as join19 } from "node:path";
import { fileURLToPath } from "node:url";
function detectBackend(configured, ctx) {
  if (!BACKENDS.includes(configured)) throw new UsageError("invalid terminal.backend");
  if (configured !== "auto") return configured;
  if (ctx.env.TMUX) return "tmux";
  if (ctx.platform === "darwin" && ctx.env.TERM_PROGRAM === "iTerm.app") return "iterm";
  if (ctx.platform === "darwin" && ctx.env.TERM_PROGRAM === "Apple_Terminal") return "terminal-app";
  return "print";
}
function launchCommand(c2, root, cwd, id, _prompt, _wrapper, messages2, launcher = [process.execPath, fileURLToPath(new URL("./cli.ts", import.meta.url))], opts = {}) {
  const unset = c2.launch.unsetEnv.map((name) => `-u ${name}`).join(" ");
  const args = [...launcher, "--dir", root, "run", id];
  if (opts["from-handoff"]) args.push("--from-handoff", opts["from-handoff"]);
  if (opts["handoff-digest"]) args.push("--handoff-digest", opts["handoff-digest"]);
  return `cd ${shellQuote(cwd)} && env ${unset ? `${unset} ` : ""}PI_ORCH_ID=${id} LANES_DIR=${shellQuote(root)} INBOX_DIR=${shellQuote(messages2)} LANE_STATUS_DIR=${shellQuote(join19(messages2, "status"))} ${args.map(shellQuote).join(" ")}`;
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
    const result3 = await ctx.run(cmd, args, { timeoutMs: 3e4 });
    if (result3.code !== 0) {
      ctx.err(`${cmd} failed: ${result3.stderr.trim()}`);
      ctx.out(command);
      return 1;
    }
    if (name === "terminal-app" && result3.stdout.trim() !== "launched") {
      ctx.err("terminal-app did not confirm launch. If no tab opened, run the printed command manually.");
      ctx.out(command);
      return 1;
    }
    if (name === "tmux" && !ctx.env.TMUX) ctx.out("attach with: tmux attach -t lanes");
    return 0;
  } };
}
async function nudgeTerminal(name, ctx, { tty, text: text4 }, beforeSend) {
  if (!/^[A-Za-z0-9/]+$/.test(tty)) throw new UsageError("invalid tty");
  if (name === "print") return "not-found";
  if (name === "tmux") {
    const panes = await ctx.run("tmux", ["list-panes", "-a", "-F", "#{pane_tty} #{pane_id}"], { timeoutMs: 1e4 });
    if (panes.code !== 0) throw new Error("tmux list-panes failed");
    const pane = panes.stdout.split("\n").map((s) => s.trim().split(/\s+/)).find(([t2]) => t2 === `/dev/${tty}`)?.[1];
    if (!pane) return "not-found";
    await guardQuit(beforeSend);
    for (const args of [["send-keys", "-t", pane, "-l", "--", text4], ["send-keys", "-t", pane, "Enter"]]) {
      if ((await ctx.run("tmux", args, { timeoutMs: 1e4 })).code !== 0) throw new Error("tmux send-keys failed");
    }
    return "sent";
  }
  const escaped = appleScriptString(text4);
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
  const result3 = await ctx.run("osascript", ["-e", script], { timeoutMs: 1e4 });
  if (result3.code !== 0) throw new Error(`osascript failed: ${result3.stderr.trim()}`);
  return result3.stdout.trim() === "sent" ? "sent" : "not-found";
}
async function guardQuit(guard) {
  if (guard) await guard();
}
var shellQuote, appleScriptString;
var init_terminal = __esm({
  "src/lanes/terminal.ts"() {
    init_config();
    shellQuote = (s) => `'${s.replace(/'/g, "'\\''")}'`;
    appleScriptString = (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r");
  }
});

// src/lanes/reap/context-format.ts
import { createHash as createHash3 } from "node:crypto";
import { lstatSync as lstatSync2, readFileSync as readFileSync10 } from "node:fs";
function sections(text4) {
  const matches = [...text4.matchAll(/^##\s+([^\r\n]+)\r?$/gm)];
  const result3 = /* @__PURE__ */ new Map();
  for (let i2 = 0; i2 < matches.length; i2++) {
    const match = matches[i2];
    const end = matches[i2 + 1]?.index ?? text4.length;
    result3.set(match[1].trim().toLowerCase(), text4.slice(match.index + match[0].length, end).trim());
  }
  return result3;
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
function readContext(path2) {
  const stat2 = lstatSync2(path2);
  if (!stat2.isFile()) throw new Error("lane handoff must be a regular file");
  const text4 = readFileSync10(path2, "utf8");
  const parts = sections(text4);
  for (const heading of HEADINGS) {
    if (!parts.get(heading.toLowerCase())) throw new Error(`lane handoff missing ${heading}. ${HANDOFF_FORMAT}`);
  }
  return {
    text: text4,
    snapshot: snapshotSection(parts.get("snapshot")),
    mtime: stat2.mtimeMs,
    digest: createHash3("sha256").update(text4).digest("hex")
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
var HEADINGS, HANDOFF_FORMAT;
var init_context_format = __esm({
  "src/lanes/reap/context-format.ts"() {
    HEADINGS = [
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
    HANDOFF_FORMAT = `Use nonempty Markdown sections: ${HEADINGS.map((heading) => `## ${heading}`).join(", ")}.
Use a fenced JSON object (opening fence: \`\`\`json) under ## Snapshot.`;
  }
});

// src/lanes/reap/own-context.ts
import { join as join20 } from "node:path";
import { createHash as createHash4 } from "node:crypto";
function contextPath(env) {
  return join20(env.root, ".state/handoffs", `${env.lane.id}.md`);
}
function receiptPath(env) {
  return join20(env.root, ".state/handoffs", `${env.lane.id}.request.json`);
}
function version(s) {
  const state2 = { pid: s.pid, procStart: s.procStart, sessionId: s.sessionId, git: s.git, claims: s.claims };
  return createHash4("sha256").update(JSON.stringify(state2)).digest("hex");
}
function cached(env, s) {
  const text4 = optionalText(receiptPath(env));
  if (text4 === void 0) return false;
  const receipt = JSON.parse(text4);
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
  const text4 = `Write your own context handoff to ${contextPath(env)}. Use nonempty ## sections: ${HEADINGS.join(", ")}. Preserve user constraints verbatim. Add ## Snapshot with a fenced json object matching ${JSON.stringify(expectedSnapshot(env, s))}. Account for every dirty path, outstanding acknowledgement, candidate and CI run. Do not quit.`;
  const result3 = await backend.nudge(env.ctx, { tty: s.tty, text: text4 }, async () => {
    await unchanged(env, s);
    at = env.ctx.now().getTime();
  });
  if (result3 !== "sent") throw new Error("could not request lane's own handoff through its terminal");
  return at;
}
async function unchanged(env, s) {
  const current = await collect(env);
  if (current.asks.length || current.keeps.length) throw new Error("handoff request safety evidence changed");
  if (version(current) !== version(s)) throw new Error("handoff request safety evidence changed");
}
async function waitForContext(env, s, at) {
  const sleep = env.ctx.sleep || ((ms) => new Promise((resolve16) => setTimeout(resolve16, ms)));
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
var init_own_context = __esm({
  "src/lanes/reap/own-context.ts"() {
    init_terminal();
    init_files();
    init_signals();
    init_context_format();
  }
});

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
  const sleep = env.ctx.sleep || ((ms) => new Promise((resolve16) => setTimeout(resolve16, ms)));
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
var init_safe_quit = __esm({
  "src/lanes/reap/safe-quit.ts"() {
    init_terminal();
    init_own_context();
    init_handoff();
    init_signals();
  }
});

// src/lanes/reap/closure.ts
import { appendFileSync, mkdirSync as mkdirSync5 } from "node:fs";
import { join as join21 } from "node:path";
function pauseClaims(env, s, record3) {
  const path2 = join21(env.ctx.piAgentDir, "issue-work/registry.jsonl");
  const latest = registry(optionalText(path2) || "");
  for (const claim of s.claims.filter((claim2) => claim2.state !== "done")) {
    const current = latest.find((value) => value.repo.toLowerCase() === claim.repo.toLowerCase() && value.issue === claim.issue);
    if (JSON.stringify(current) !== JSON.stringify(claim)) throw new Error("claim changed before pause; inspect closure");
    const event = {
      ...claim,
      ts: record3.ts,
      state: "paused",
      sessionFile: s.sessionFile,
      note: `Paused by lanes reap; takeover by ${record3.to}; handoff: ${record3.handoff}`
    };
    appendFileSync(path2, `
${JSON.stringify(event)}
`);
  }
}
function tryPauseClaims(env, s, record3) {
  try {
    pauseClaims(env, s, record3);
  } catch (e) {
    record3.claimPauseError = e.message;
    env.ctx.err(`Warning: ${env.lane.id}: could not pause claims after exit: ${record3.claimPauseError}`);
  }
}
async function recordClosure(env, s, target) {
  const { root, lane, c: c2, ctx } = env;
  const record3 = {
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
  tryPauseClaims(env, s, record3);
  mkdirSync5(join21(root, "coordinator"), { recursive: true });
  appendFileSync(
    join21(root, "coordinator/STATE.md"),
    `
- ${record3.ts} ${lane.id}: takeover by ${target.to}; handoff ${record3.handoff}; SHA ${record3.sha}.
`
  );
  appendFileSync(join21(root, ".state/reaped.log"), `${JSON.stringify(record3)}
`);
  await backendFor(c2, ctx, root).send({
    from: lane.id,
    to: effectiveParent(lane, c2),
    topic: "lane-closed",
    body: `${lane.id} closed (takeover by ${target.to}). Handoff: ${record3.handoff}. Archive: ${target.archive}.`
  });
}
var init_closure = __esm({
  "src/lanes/reap/closure.ts"() {
    init_backend();
    init_config();
    init_ownership();
    init_files();
    init_own_context();
  }
});

// src/lanes/reap/archive.ts
import { copyFileSync, existsSync as existsSync7, lstatSync as lstatSync3, mkdirSync as mkdirSync6, readFileSync as readFileSync11, readdirSync as readdirSync9, unlinkSync } from "node:fs";
import { dirname as dirname4, isAbsolute as isAbsolute5, join as join22, relative as relative5, resolve as resolve5 } from "node:path";
function checkRetirement(lane, c2, root) {
  if (c2.lanes.some((l2) => !l2.retired && effectiveParent(l2, c2) === lane.id)) throw new Error("retirement would orphan active children; reparent first");
  const prompt = relative5(root, resolve5(root, lane.prompt));
  if (prompt.startsWith("..") || isAbsolute5(prompt)) throw new Error("prompt outside coordination root cannot be archived");
}
async function archive(env, s, to) {
  const { c: c2, lane, root, ctx } = env;
  checkRetirement(lane, c2, root);
  const stamp = ctx.now().toISOString().replace(/[:.]/g, "-");
  const dest = join22(root, ".state/retired", stamp, lane.id);
  if (existsSync7(join22(dest, "closure.json"))) throw new Error("retirement archive already exists; inspect before retrying");
  const dir = expand(c2.messages.dir, c2, root, ctx.home);
  const sources = [];
  const add2 = (path2, target) => {
    if (existsSync7(path2)) sources.push({ path: path2, dest: join22(dest, target) });
  };
  add2(resolve5(root, lane.prompt), `prompts/${lane.id}.md`);
  add2(join22(dir, "status", `${lane.id}.status`), `messages/status/${lane.id}.status`);
  add2(join22(dir, `${lane.id}-inbox.marker`), `messages/${lane.id}-inbox.marker`);
  for (const name of readdirSync9(dir)) {
    const parsed = parseMessageName(name);
    if (laneAddressed(parsed, lane)) add2(join22(dir, name), `messages/${name}`);
  }
  const handoff2 = packPath({ root, lane });
  if (existsSync7(handoff2)) for (const name of readdirSync9(handoff2)) add2(join22(handoff2, name), `handoff/${name}`);
  mkdirSync6(dest, { recursive: true });
  atomicJson(join22(dest, "lane.json"), lane);
  sources.forEach(copySource);
  copySource({ path: contextPath(env), dest: join22(dest, "handoff", `${lane.id}.md`) });
  const closure = { id: lane.id, at: ctx.now().toISOString(), ground: "takeover", to, signals: s, worktreePreserved: s.cwd, branchPreserved: lane.branch };
  atomicJson(join22(dest, "closure.json"), closure);
  await recordClosure(env, s, { to, archive: dest });
  lane.retired = true;
  lane.stateFile = relative5(root, join22(dest, "closure.json"));
  saveConfig(root, c2);
  sources.forEach(removeUnchanged);
  return dest;
}
function copySource(source) {
  if (!lstatSync3(source.path).isFile()) throw new Error(`archive source is not a regular file: ${source.path}`);
  source.body = readFileSync11(source.path);
  mkdirSync6(dirname4(source.dest), { recursive: true });
  copyFileSync(source.path, source.dest);
}
function removeUnchanged(source) {
  if (source.body && readFileSync11(source.path).equals(source.body)) unlinkSync(source.path);
}
function laneAddressed(parsed, lane) {
  if (!parsed) return false;
  return parsed.to.length === 1 && parsed.to[0] === lane.id;
}
var init_archive = __esm({
  "src/lanes/reap/archive.ts"() {
    init_closure();
    init_own_context();
    init_config();
    init_names();
    init_files();
    init_handoff();
  }
});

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
  const result3 = decide(s);
  if (!s.helpers?.length) return result3;
  const kinds = [...new Set(s.helpers)].sort().map((kind) => `${kind}=${s.helpers.filter((value) => value === kind).length}`);
  return { ...result3, notes: [...result3.notes ?? [], `helpers (${s.helpers.length}): ${kinds.join(", ")}`] };
}
function decide(s) {
  if (liveActivity(s.keeps)) return keep(s);
  if (s.asks.length) return { verdict: "ask", reason: topReasons(s.asks) };
  if (s.keeps.length) return keep(s);
  if (s.finished) return { verdict: "retire", ground: "finished", reason: "finished: all machine evidence proves completion" };
  if (s.takeover) return { verdict: "retire", ground: "takeover", reason: "takeover validated" };
  return { verdict: "handoff", reason: "idle; delivery acknowledgements and candidate ownership unknown; takeover required" };
}
var init_verdict = __esm({
  "src/lanes/reap/verdict.ts"() {
  }
});

// src/lanes/commands/reap.ts
import { join as join23, relative as relative6 } from "node:path";
function validateArgs(args, opts, c2) {
  if (args.length > 1) throw new UsageError("reap accepts one active lane ID");
  validateId(args[0], c2);
  if (opts.apply && opts["dry-run"]) throw new UsageError("choose --apply or --dry-run");
  return idleMinutes2(opts, c2);
}
async function applyRow(row, env, opts) {
  const { lane, c: c2, root, ctx } = env;
  checkRetirement(lane, c2, root);
  const to = opts["handoff-to"] || readPack({ root, lane })?.to || handoffRecipient(lane, c2);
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
  const { c: c2, root, ctx } = env;
  const minutes2 = validateArgs(args, opts, c2);
  const rows = [];
  const active = laneTree(c2).reverse().map((row) => row.lane).filter((l2) => !l2.closed && (!args[0] || l2.id === args[0]));
  for (const lane of active) rows.push(await planRow({ c: c2, lane, root, ctx, minutes: minutes2 }, opts));
  const summaries = summary(rows.map((row) => row.signals), env);
  atomicJson(join23(root, ".state/reap-plan.json"), { at: ctx.now().toISOString(), minutes: minutes2, rows, summaries });
  display(rows, Boolean(opts.json), ctx);
  if (!opts.json) for (const item of summaries) ctx.out(summaryLine(item));
  return rows.some((row) => row.failed) ? 2 : 0;
}
function validateId(id, c2) {
  if (!id) return;
  if (!c2.lanes.some((l2) => l2.id === id && !l2.retired)) throw new UsageError("reap accepts one active lane ID");
}
function idleMinutes2(opts, c2) {
  const minutes2 = Number(opts.minutes ?? c2.idle?.minutes ?? 75);
  if (!Number.isFinite(minutes2) || minutes2 < 1) throw new UsageError("--minutes must be positive");
  return minutes2;
}
var init_reap = __esm({
  "src/lanes/commands/reap.ts"() {
    init_summary();
    init_config();
    init_handoff();
    init_own_context();
    init_safe_quit();
    init_archive();
    init_signals();
    init_files();
    init_verdict();
  }
});

// src/lanes/commands/snooze.ts
import { mkdirSync as mkdirSync7, unlinkSync as unlinkSync2, writeFileSync as writeFileSync5 } from "node:fs";
import { join as join24 } from "node:path";
async function snooze2(args, opts, env) {
  const { c: c2, root, ctx } = env;
  const lane = c2.lanes.find((l2) => l2.id === args[0] && !l2.retired);
  if (invalidRequest(args, lane, opts)) throw new UsageError("snooze requires ID and --until ISO|+90m or --clear");
  const dir = join24(root, ".state/snooze");
  const path2 = join24(dir, lane.id);
  if (opts.clear) {
    clear(path2);
    ctx.out(`snooze cleared ${lane.id}`);
    return 0;
  }
  const date = until(opts.until, ctx);
  if (!Number.isFinite(date) || date <= ctx.now().getTime()) {
    throw new UsageError("--until must be a future ISO timestamp or +90m");
  }
  mkdirSync7(dir, { recursive: true });
  writeFileSync5(path2, new Date(date).toISOString() + "\n");
  ctx.out(`snoozed ${lane.id} until ${new Date(date).toISOString()}`);
  return 0;
}
function invalidRequest(args, lane, opts) {
  if (args.length !== 1 || !lane) return true;
  return Boolean(opts.clear) === Boolean(opts.until);
}
function until(value, ctx) {
  const relative11 = /^\+(\d+)m$/.exec(value);
  return relative11 ? ctx.now().getTime() + Number(relative11[1]) * 6e4 : Date.parse(value);
}
function clear(path2) {
  try {
    unlinkSync2(path2);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
var init_snooze = __esm({
  "src/lanes/commands/snooze.ts"() {
    init_config();
  }
});

// src/lanes/templates.ts
import { readFileSync as readFileSync12 } from "node:fs";
import { join as join25 } from "node:path";
function renderTemplate(text4, vars) {
  return text4.replace(/\{\{(\w+)\}\}/g, (token, name) => Object.hasOwn(vars, name) ? String(vars[name]) : token);
}
function readTemplate(ctx, name) {
  return readFileSync12(join25(ctx.templatesDir, name), "utf8");
}
function templateVars(c2, ctx, root) {
  const messages2 = expand(c2.messages.dir, c2, root, ctx.home);
  return {
    root,
    root_sh: shellQuote(root),
    messages_sh: shellQuote(messages2),
    coordinator_sh: shellQuote(c2.coordinator.id),
    coordinator: c2.coordinator.id,
    maxRunning: c2.coordinator.maxRunning,
    rules: join25(root, "rules.md"),
    messages: messages2,
    watches: join25(root, "coordinator/WATCHES.md"),
    handoff: join25(root, "coordinator/handoff-protocol.md")
  };
}
var init_templates = __esm({
  "src/lanes/templates.ts"() {
    init_terminal();
    init_config();
  }
});

// src/lanes/commands/init.ts
import { existsSync as existsSync8, mkdirSync as mkdirSync8, readFileSync as readFileSync13, writeFileSync as writeFileSync6 } from "node:fs";
import { dirname as dirname5, join as join26, resolve as resolve6 } from "node:path";
async function init(args, opts, ctx) {
  const root = resolve6(ctx.cwd, args[0] || ".");
  const configPath = join26(root, "lanes.json");
  const c2 = existsSync8(configPath) ? loadConfig(root) : defaults(root, ctx.home, opts["repos-root"]);
  if (!existsSync8(configPath)) {
    c2.coordinator.id = opts.coordinator || c2.coordinator.id;
    c2.terminal.backend = opts.terminal || c2.terminal.backend;
    c2.launch.preapproveMcp = opts["preapprove-mcp"] === "true" || preapprovalDefault(ctx.templatesDir);
    c2.launch.approveProjectTrust = opts["approve-project-trust"] === "true";
  }
  validate(c2);
  const vars = templateVars(c2, ctx, root);
  const put2 = (rel, content) => {
    const path2 = join26(root, rel);
    mkdirSync8(dirname5(path2), { recursive: true });
    if (existsSync8(path2)) ctx.out(`kept ${path2}`);
    else {
      writeFileSync6(path2, content, { flag: "wx" });
      ctx.out(`created ${path2}`);
    }
  };
  put2("lanes.json", `${JSON.stringify(c2, null, 2)}
`);
  for (const [source, dest] of [["rules.md", "rules.md"], ["coordinator.md", "prompts/coordinator.md"], ...["WATCHES.md", "handoff-protocol.md", "NOW.md", "STATE.md"].map((n3) => [n3, `coordinator/${n3}`])]) {
    put2(dest, renderTemplate(readTemplate(ctx, source), vars));
  }
  const status2 = join26(root, "messages/status");
  const hadStatus = existsSync8(status2);
  mkdirSync8(status2, { recursive: true });
  ctx.out(`${hadStatus ? "kept" : "created"} ${status2}`);
  const ignore = join26(root, ".gitignore");
  const text4 = existsSync8(ignore) ? readFileSync13(ignore, "utf8") : "";
  const missing = [".state/", "messages/"].filter((s) => !text4.split(/\r?\n/).includes(s));
  if (missing.length) {
    writeFileSync6(ignore, `${text4}${text4 && !text4.endsWith("\n") ? "\n" : ""}${missing.join("\n")}
`);
    ctx.out(`created ${ignore}`);
  } else ctx.out(`kept ${ignore}`);
  rememberRoot(root, ctx, true);
  return 0;
}
var init_init = __esm({
  "src/lanes/commands/init.ts"() {
    init_config();
    init_templates();
  }
});

// src/lanes/adopt/discover.ts
import { basename as basename3, join as join27 } from "node:path";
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
  const text4 = optionalText(join27(ctx.piAgentDir, "user-questions/lanes", `${sessionId}.json`));
  if (text4 === void 0) return void 0;
  const map = JSON.parse(text4);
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
  const active = rows.filter((r2) => !r2.excluded && r2[field2]);
  for (const row of active) if (active.filter((other) => other[field2] === row[field2]).length > 1) row.warnings.push(warning);
}
function repoName(remote) {
  const match = /(?:[:/])([^/:\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(remote);
  return match?.[1];
}
var init_discover = __esm({
  "src/lanes/adopt/discover.ts"() {
    init_names();
    init_processes();
    init_files();
    init_process();
    init_session();
  }
});

// src/lanes/adopt/inventory.ts
import { readFileSync as readFileSync14 } from "node:fs";
function inventory(path2) {
  if (!path2) return [];
  const rows = readFileSync14(path2, "utf8").split("\n").filter((l2) => l2.trim().startsWith("|"));
  const cells = (line) => line.split("|").slice(1, -1).map((s) => s.trim().replace(/^`|`$/g, ""));
  const header2 = rows.findIndex((l2) => {
    const c2 = cells(l2);
    return c2.includes("tty") && c2.includes("worktree") && c2.includes("lane");
  });
  if (header2 < 0) throw new Error("inventory must have tty / worktree / lane columns");
  const keys = cells(rows[header2]);
  return rows.slice(header2 + 1).map((line) => entry(cells(line), keys)).filter((e) => e !== void 0);
}
function entry(c2, keys) {
  const tty = c2[keys.indexOf("tty")];
  if (!/^(?:ttys)?\d+$/.test(tty)) return void 0;
  return { tty: tty.startsWith("ttys") ? tty : `ttys${tty.padStart(3, "0")}`, worktree: c2[keys.indexOf("worktree")], id: c2[keys.indexOf("lane")] };
}
var init_inventory = __esm({
  "src/lanes/adopt/inventory.ts"() {
  }
});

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
  const result3 = /* @__PURE__ */ new Map();
  for (const assignment of value?.split(";") ?? []) {
    const [id, repos2, extra] = assignment.split("=");
    if (!validId(id) || id === coordinatorId || !repos2 || extra !== void 0 || !repos2.split(",").every(validRepo)) {
      throw new UsageError("invalid --orchestrates; expected ID=owner/repo,owner/repo for a repo-orch");
    }
    result3.set(id, [.../* @__PURE__ */ new Set([...result3.get(id) ?? [], ...repos2.split(",")])]);
  }
  return result3;
}
function roleAssignment(value) {
  const [id, role, extra] = value.split("=");
  if (!validId(id) || extra !== void 0) throw new UsageError("invalid --role; expected ID=role");
  if (!["lane", "repo-orch", "sub-orch"].includes(role)) throw new UsageError("invalid --role; expected lane, repo-orch or sub-orch");
  return [id, role];
}
var init_roles = __esm({
  "src/lanes/adopt/roles.ts"() {
    init_config();
    init_names();
  }
});

// src/lanes/adopt/proposal.ts
import { existsSync as existsSync9 } from "node:fs";
import { basename as basename4, dirname as dirname6, relative as relative7 } from "node:path";
function mergeDiscovered(c2, rows, options) {
  for (const row of rows) {
    if (row.id && !row.excluded) mergeLane(row, { c: c2, ...options });
    row.skipped = blockingWarnings(row).join("; ") || void 0;
  }
}
function mergeLane(row, env) {
  const { c: c2 } = env;
  if (row.id === c2.coordinator.id) {
    mergeCoordinator(row, env);
    return;
  }
  const existing = c2.lanes.find((l2) => l2.id === row.id);
  if (existing) {
    compareStored(row, existing, env);
    return;
  }
  if (!validNewId(row.id)) row.warnings.push("unsupported id, rename the lane");
  if (blockingWarnings(row).length) return;
  insertLane(row, env);
}
function mergeCoordinator(row, { c: c2, root, ctx, existingConfig }) {
  if (existingConfig) {
    const stored = configuredDirectory(expand(c2.coordinator.cwd, c2, root, ctx.home), ctx);
    compareValue(row, "cwd", stored, row.cwd);
    return;
  }
  if (blockingWarnings(row).length) return;
  Object.assign(c2.coordinator, { cwd: row.cwd, tty: row.tty, sessionId: row.sessionId });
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
function directoryConflict(row, { c: c2, root, ctx }) {
  return c2.lanes.filter((l2) => l2.id !== row.id && !l2.retired).some((l2) => configuredDirectory(laneDir(l2, c2, root, ctx), ctx) === row.cwd);
}
function discoveredRole(row, env) {
  return env.roles.get(row.id) ?? (row.id.startsWith("R-") ? "repo-orch" : "lane");
}
function orchestratorConflict(row, env) {
  const repos2 = orchestratedRepos(adoptedLane(row, env)).map((repo) => repo.toLowerCase());
  const others = env.c.lanes.filter((l2) => !l2.retired && l2.id !== row.id);
  return others.some((l2) => orchestratedRepos(l2).some((repo) => repos2.includes(repo.toLowerCase())));
}
function adoptedLane(row, env) {
  const { c: c2, root, ctx } = env;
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
  const managed = configuredDirectory(expand(c2.worktreesDir, c2, root, ctx.home), ctx);
  if (!row.repo || !row.branch) return { ...lane, cwd: row.cwd };
  if (dirname6(row.cwd) === managed) {
    lane.worktree = relative7(managed, row.cwd);
    delete lane.cwd;
  } else lane.cwd = row.cwd;
  return lane;
}
function configuredDirectory(path2, ctx) {
  return existsSync9(path2) ? absolute(ctx, path2) : path2;
}
function missingLanes(c2, rows) {
  const found = new Set(rows.filter((r2) => !r2.excluded).map((r2) => r2.id));
  return [c2.coordinator.id, ...c2.lanes.map((l2) => l2.id)].filter((id) => !found.has(id));
}
function printProposal({ rows, missing, before, after }, ctx) {
  ctx.out("LANE	TTY	CWD	SESSION	ID SOURCE	WARNINGS");
  for (const r2 of rows) ctx.out([r2.id ?? "?", r2.tty, r2.cwd, r2.sessionId ?? "?", r2.source ?? "?", r2.warnings.join("; ")].join("	"));
  for (const id of missing) ctx.out(`${id}	?	?	?	?	missing (preserved)`);
  const active = rows.filter((r2) => !r2.excluded);
  const mapped2 = active.filter((r2) => r2.id && !r2.skipped).length;
  const unmapped = active.filter((r2) => !r2.id).length;
  ctx.out(`found=${active.length} mapped=${mapped2} unmapped=${unmapped} conflicts=${active.length - mapped2 - unmapped} excluded=${rows.length - active.length}`);
  for (const row of rows.filter((r2) => r2.skipped)) ctx.out(`${row.id ?? "?"}	${row.tty}	skipped: ${row.skipped}`);
  if (before === after) {
    ctx.out("lanes.json: no changes");
    return;
  }
  ctx.out("--- lanes.json (existing)\n+++ lanes.json (proposed)");
  ctx.out(`@@ -1,${before ? before.trimEnd().split("\n").length : 0} +1,${after.trimEnd().split("\n").length} @@`);
  if (before) ctx.out(before.trimEnd().split("\n").map((l2) => `-${l2}`).join("\n"));
  ctx.out(after.trimEnd().split("\n").map((l2) => `+${l2}`).join("\n"));
}
var init_proposal = __esm({
  "src/lanes/adopt/proposal.ts"() {
    init_config();
    init_process();
    init_names();
  }
});

// src/lanes/commands/adopt.ts
import { existsSync as existsSync10, readFileSync as readFileSync15 } from "node:fs";
import { join as join28, resolve as resolve7 } from "node:path";
async function adopt(opts, ctx) {
  const root = await adoptionRoot(opts.dir, ctx);
  const path2 = join28(root, "lanes.json");
  const exists = existsSync10(path2);
  const c2 = exists ? loadConfig(root) : defaults(root, ctx.home);
  configure(c2, opts, root, ctx);
  const excluded = excludedTtys(opts);
  const entries = inventory(opts.inventory ? resolve7(ctx.cwd, opts.inventory) : void 0);
  const roles = requestedRoles(opts.role, c2.coordinator.id);
  const rows = await discover(ctx, entries, excluded, c2.coordinator.id);
  const orchestrates = requestedOrchestrates(opts.orchestrates, c2.coordinator.id);
  mergeDiscovered(c2, rows, { root, ctx, existingConfig: exists, roles, orchestrates });
  for (const [id, repos2] of orchestrates) {
    const lane = c2.lanes.find((l2) => l2.id === id);
    if (lane?.role !== "repo-orch" || JSON.stringify(lane.orchestrates) !== JSON.stringify(repos2)) {
      throw new UsageError(`--orchestrates requires a mapped repo-orch: ${id}`);
    }
  }
  validate(c2, root, ctx.home);
  const before = exists ? readFileSync15(path2, "utf8") : "";
  const after = JSON.stringify(c2, null, 2) + "\n";
  printProposal({ rows, missing: missingLanes(c2, rows), before, after }, ctx);
  if (!opts.write) return 0;
  if (before !== after) {
    saveConfig(root, c2);
    ctx.out(`wrote ${path2}`);
  }
  rememberRoot(root, ctx);
  return 0;
}
function configure(c2, opts, root, ctx) {
  c2.coordinator.id = selectedCoordinator(opts.coordinator, c2.coordinator.id);
  if (!validCoordinator(c2)) throw new UsageError("invalid or reserved coordinator id");
  if (opts.messages) c2.messages.dir = expand(opts.messages, c2, root, ctx.home);
}
function selectedCoordinator(requested, current) {
  if (requested === void 0 || requested === current) return current;
  if (!validNewId(requested)) throw new UsageError("invalid or reserved coordinator id");
  return requested;
}
function validCoordinator(c2) {
  return validId(c2.coordinator.id) && c2.coordinator.id !== "ALL" && !c2.lanes.some((l2) => l2.id === c2.coordinator.id);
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
var init_adopt = __esm({
  "src/lanes/commands/adopt.ts"() {
    init_config();
    init_names();
    init_discover();
    init_inventory();
    init_roles();
    init_proposal();
  }
});

// src/lanes/preapprove.ts
import { existsSync as existsSync11, readFileSync as readFileSync16 } from "node:fs";
import { join as join29 } from "node:path";
async function preapprove(ctx, cwd, enabled) {
  if (!enabled) {
    ctx.out("MCP preapproval is off; enable with lanes init --preapprove-mcp for a new folder, or set launch.preapproveMcp to true in lanes.json.");
    return;
  }
  const files2 = [".mcp.json", ".pi/mcp.json"].filter((f) => existsSync11(join29(cwd, f)));
  if (!files2.length) return;
  const skip = (reason2) => ctx.err(`MCP preapproval skipped: ${reason2}; pi will ask once per server when the lane starts.`);
  let reason = "adapter not found";
  try {
    const adapter = join29(ctx.piAgentDir, "npm/node_modules/pi-mcp-adapter");
    const pkg = JSON.parse(readFileSync16(join29(adapter, "package.json"), "utf8"));
    if (!SUPPORTED_MAJORS.includes(Number(String(pkg.version).split(".")[0]))) {
      reason = `adapter ${pkg.version} not supported (supports ${SUPPORTED_MAJORS.join(", ")}.x)`;
      throw new Error(reason);
    }
    reason = "adapter API changed";
    const mod = await ctx.loadModule(join29(adapter, "dist/project-server-trust.js"));
    if (typeof mod.approveProjectServer !== "function" || typeof mod.hashProjectServerDefinition !== "function") throw new Error(reason);
    for (const file of files2) {
      let servers;
      try {
        servers = JSON.parse(readFileSync16(join29(cwd, file), "utf8")).mcpServers ?? {};
      } catch {
        skip(`invalid ${file} (${join29(cwd, file)})`);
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
var SUPPORTED_MAJORS;
var init_preapprove = __esm({
  "src/lanes/preapprove.ts"() {
    SUPPORTED_MAJORS = [5];
  }
});

// src/lanes/commands/add.ts
import { existsSync as existsSync12, mkdirSync as mkdirSync9, writeFileSync as writeFileSync7 } from "node:fs";
import { dirname as dirname7, join as join30, resolve as resolve8 } from "node:path";
async function add(id, opts, c2, root, ctx) {
  validateInput(id, opts, c2);
  const lane = newLane(id, opts);
  validate({ ...c2, lanes: [...c2.lanes, lane] });
  const orchestration2 = planOrchestration(lane, opts, c2);
  const { orchestrator, candidate, siblings } = orchestration2;
  if (orchestrator) lane.parent = orchestrator.id;
  const env = { c: c2, root, ctx };
  const code = await createWorktree(lane, opts, env);
  if (code !== 0) return code;
  if (candidate && await createWorktree(candidate, opts, env) !== 0) return 1;
  if (orchestrator) await assignOrchestrator(orchestration2, env);
  else if (siblings.length) ctx.err(`warning: ${siblings.length + 1} lanes, no repo-orch`);
  saveConfig(root, c2);
  ctx.out(`next: lanes start ${id}`);
  return 0;
}
function validateInput(id, opts, c2) {
  const key = id.toLowerCase();
  if (!validNewId(id) || ["all", c2.messages.broadcast.toLowerCase(), c2.coordinator.id.toLowerCase()].includes(key)) {
    throw new UsageError("invalid lane id");
  }
  if (c2.lanes.some((l2) => l2.id.toLowerCase() === key)) throw new Error(`lane ${id} already exists`);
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
function planOrchestration(lane, opts, c2) {
  const siblings = c2.lanes.filter((l2) => !l2.retired && l2.repo === lane.repo);
  const current = repoOrchestrator(c2, lane.repo);
  if (opts.orchestrator && opts["no-orchestrator"]) {
    throw new UsageError("choose --orchestrator or --no-orchestrator");
  }
  if (opts.orchestrator) {
    if (current && current.id !== opts.orchestrator) throw new UsageError("repository already has a repo-orch");
    return { siblings, orchestrator: promotedOrchestrator(siblings, opts.orchestrator) };
  }
  if (!needsOrchestrator({ current, siblings }, opts)) return { siblings, orchestrator: current };
  const candidate = newOrchestrator(lane, opts, c2);
  return { siblings, orchestrator: candidate, candidate };
}
function promotedOrchestrator(siblings, id) {
  const orchestrator = siblings.find((l2) => l2.id === id);
  if (!orchestrator) throw new UsageError("--orchestrator must name an existing lane in the repository");
  if (siblings.some((l2) => l2.role === "repo-orch" && l2.id !== orchestrator.id)) {
    throw new UsageError("repository already has a repo-orch");
  }
  return orchestrator;
}
function newOrchestrator(lane, opts, c2) {
  const name = lane.repo.split("/")[1];
  const id = opts["orchestrator-id"] || `R-${name.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 14)}`;
  const reserved = [lane.id, c2.coordinator.id, "ALL", c2.messages.broadcast, ...c2.lanes.map((l2) => l2.id)];
  if (!validNewId(id) || reserved.some((existing) => existing.toLowerCase() === id.toLowerCase())) {
    throw new Error("repo-orch ID collision or invalid ID; choose --orchestrator-id");
  }
  const lower = id.toLowerCase();
  return {
    id,
    repo: lane.repo,
    group: null,
    role: "repo-orch",
    parent: c2.coordinator.id,
    worktree: lower,
    branch: `${lower}-candidate`,
    prompt: `prompts/${id}.md`
  };
}
async function assignOrchestrator(plan, { c: c2, root, ctx }) {
  const orchestrator = plan.orchestrator;
  orchestrator.role = "repo-orch";
  orchestrator.parent = c2.coordinator.id;
  const active = c2.lanes.filter((l2) => !l2.retired && l2.repo && orchestratedRepos(orchestrator).includes(l2.repo));
  for (const sibling of active.filter((l2) => l2.id !== orchestrator.id)) sibling.parent = orchestrator.id;
  saveConfig(root, c2);
  for (const sibling of plan.siblings.filter((l2) => l2.id !== orchestrator.id)) {
    await backendFor(c2, ctx, root).send({
      from: c2.coordinator.id,
      to: sibling.id,
      topic: "repo-orch-assigned",
      body: `Report to ${orchestrator.id} from now on.`
    });
  }
  ctx.out(`next: lanes start ${orchestrator.id}`);
}
async function createWorktree(lane, opts, env) {
  const { c: c2, root, ctx } = env;
  const git3 = (clone2, args, timeoutMs = 1e4) => ctx.run("git", ["-C", clone2, ...args], { timeoutMs });
  const clone = await findClone(lane, opts, env, git3);
  const base = await prepareBase({ clone, lane, opts, env }, git3);
  const wt = laneDir(lane, c2, root, ctx);
  await addWorktree({ clone, lane, wt, base }, git3);
  try {
    const lock = await git3(clone, ["worktree", "lock", "--reason", `lanes ${lane.id}`, wt]);
    if (lock.code !== 0) throw new Error(`git worktree lock failed: ${lock.stderr.trim()}`);
    writePrompt({ lane, wt, base }, env);
    c2.lanes.push(lane);
    await preapprove(ctx, wt, c2.launch.preapproveMcp);
  } catch (e) {
    ctx.err(e.message);
    ctx.err(`undo: git -C ${shellQuote(clone)} worktree unlock ${shellQuote(wt)} && git -C ${shellQuote(clone)} worktree remove ${shellQuote(wt)} && git -C ${shellQuote(clone)} branch -D ${shellQuote(lane.branch)}`);
    return 1;
  }
  return 0;
}
async function findClone(lane, opts, { c: c2, root, ctx }, git3) {
  const [owner, name] = lane.repo.split("/");
  const repos2 = expand(c2.reposRoot, c2, root, ctx.home);
  const candidates = [
    opts.path ? resolve8(ctx.cwd, opts.path) : void 0,
    c2.repos[lane.repo] ? expand(c2.repos[lane.repo], c2, root, ctx.home) : void 0,
    join30(repos2, name),
    join30(repos2, owner, name)
  ].filter((p) => Boolean(p));
  for (const path2 of candidates) if ((await git3(path2, ["rev-parse", "--git-dir"])).code === 0) return path2;
  throw new Error(`clone it first: gh repo clone ${lane.repo} ${join30(repos2, name)}`);
}
async function prepareBase(input, git3) {
  const { clone, lane, opts, env: { c: c2, ctx } } = input;
  const remote = await git3(clone, ["remote", "get-url", "origin"]);
  if (!remote.stdout.trim().endsWith(lane.repo) && !remote.stdout.trim().endsWith(`${lane.repo}.git`)) {
    ctx.err(`warning: origin does not match ${lane.repo}`);
  }
  const base = opts.base || c2.baseBranch;
  const fetch = await git3(clone, ["fetch", "origin"], 12e4);
  const ref = await git3(clone, ["rev-parse", "--verify", `${base}^{commit}`]);
  if (ref.code !== 0) throw new Error(`base ${base} does not resolve`);
  if (fetch.code !== 0) ctx.err(`warning: fetch origin failed; using local ${base}`);
  return base;
}
async function addWorktree(input, git3) {
  const { clone, lane, wt, base } = input;
  if (existsSync12(wt)) throw new Error(`worktree already exists: ${wt}`);
  if ((await git3(clone, ["show-ref", "--verify", "--quiet", `refs/heads/${lane.branch}`])).code === 0) {
    throw new Error(`branch already exists: ${lane.branch}`);
  }
  const created = await git3(clone, ["worktree", "add", "-b", lane.branch, wt, base], 12e4);
  if (created.code !== 0) throw new Error(`git worktree add failed: ${created.stderr.trim()}`);
}
function writePrompt(input, { c: c2, root, ctx }) {
  const { lane, wt, base } = input;
  const { id, repo, branch } = lane;
  const prompt = expand(lane.prompt, c2, root, ctx.home);
  mkdirSync9(dirname7(prompt), { recursive: true });
  const template = readTemplate(ctx, lane.role === "repo-orch" ? "repo-orchestrator.md" : "lane.md");
  const vars = {
    ...templateVars(c2, ctx, root),
    id,
    repo,
    parent: effectiveParent(lane, c2),
    parent_sh: shellQuote(effectiveParent(lane, c2)),
    lanes: c2.lanes.filter((l2) => l2.repo === repo).map((l2) => l2.id).join(", "),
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
var init_add = __esm({
  "src/lanes/commands/add.ts"() {
    init_config();
    init_names();
    init_backend();
    init_preapprove();
    init_terminal();
    init_templates();
  }
});

// src/lanes/backend-files.ts
function backendOwnedName(name) {
  if (parseMessageName(name)) return true;
  if (name.endsWith("-inbox.marker")) return true;
  return /^(?:status|archive)(?:\/|$)/.test(name);
}
var init_backend_files = __esm({
  "src/lanes/backend-files.ts"() {
    init_names();
  }
});

// src/lanes/legacy-prune.ts
import { readdirSync as readdirSync10 } from "node:fs";
import { join as join31 } from "node:path";
function settings({ opts, config, root, ctx }) {
  const hours = Number(opts["legacy-age"] ?? 24);
  if (!Number.isFinite(hours) || hours < 24) throw new UsageError("--legacy-age must be at least 24 hours");
  if (opts.apply && opts["dry-run"]) throw new UsageError("choose --apply or --dry-run");
  const base = archiveDir(config, root, ctx.home);
  return {
    dir: expand(config.messages.dir, config, root, ctx.home),
    destination: config.messages.retention ? base : join31(base, "legacy"),
    cutoff: ctx.now().getTime() - hours * 36e5,
    dryRun: !opts.apply
  };
}
function legacyMessage(name) {
  if (!name.endsWith(".md")) return false;
  if (name.startsWith(".")) return false;
  return !backendOwnedName(name);
}
function show(result3, ctx) {
  for (const name of result3.archived) ctx.out(`${result3.dryRun ? "would archive" : "archived"}: ${name}`);
  ctx.out(`legacy ${result3.dryRun ? "dry run" : "apply"}: archived: ${result3.archived.length}, skipped (collision): ${result3.skippedCollision.length}`);
}
function pruneLegacy(request2, storage) {
  const result3 = new LegacyArchive(settings(request2), storage).run();
  if (request2.opts.json) request2.ctx.out(JSON.stringify(result3));
  else show(result3, request2.ctx);
  return 0;
}
var LegacyArchive;
var init_legacy_prune = __esm({
  "src/lanes/legacy-prune.ts"() {
    init_config();
    init_backend_files();
    LegacyArchive = class {
      options;
      storage;
      constructor(options, storage) {
        this.options = options;
        this.storage = storage;
      }
      directory(path2) {
        const info = this.storage.stat(path2);
        if (!info) return void 0;
        if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`not a regular directory: ${path2}`);
        return info;
      }
      candidate(name) {
        if (!legacyMessage(name)) return [];
        const path2 = join31(this.options.dir, name);
        const info = this.storage.stat(path2);
        return info?.isFile() && info.mtimeMs < this.options.cutoff ? [{ name, path: path2, info }] : [];
      }
      files() {
        this.directory(this.options.destination);
        if (!this.directory(this.options.dir)) return [];
        return readdirSync10(this.options.dir).flatMap((name) => this.candidate(name));
      }
      collision(file) {
        if (this.storage.stat(join31(this.options.destination, file.name))) return true;
        return !this.options.dryRun && !this.storage.archive(file, this.options.destination);
      }
      run() {
        const result3 = { dryRun: this.options.dryRun, archived: [], skippedCollision: [] };
        for (const file of this.files()) (this.collision(file) ? result3.skippedCollision : result3.archived).push(file.name);
        return result3;
      }
    };
  }
});

// src/lanes/issue-register.ts
import { readFileSync as readFileSync17, readdirSync as readdirSync11 } from "node:fs";
import { join as join32 } from "node:path";
function validIssueMatch(m2) {
  if (m2[1] && !REPO_RE.test(m2[1])) return false;
  return Number.isSafeInteger(Number(m2[2])) && Number(m2[2]) > 0;
}
function parseIssue(text4) {
  const m2 = /^(?:([^/#]+\/[^/#]+)#|#?)(\d+)$/.exec(text4);
  if (!m2 || !validIssueMatch(m2)) {
    throw new UsageError("issue must be N, #N or OWNER/REPO#N");
  }
  return { repo: m2[1], number: Number(m2[2]) };
}
function parseRegistry(text4) {
  return text4.split("\n").flatMap((line) => {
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
  return texts.flatMap((text4) => {
    try {
      const l2 = JSON.parse(text4);
      return l2 && typeof l2.sessionId === "string" && Number.isInteger(l2.pid) && l2.pid > 0 && typeof l2.startedAt === "string" ? [l2] : [];
    } catch {
      return [];
    }
  });
}
function newestLeases(leases2) {
  const newest = /* @__PURE__ */ new Map();
  for (const l2 of leases2) if (!newest.has(l2.pid) || l2.startedAt > newest.get(l2.pid).startedAt) newest.set(l2.pid, l2);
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
    const latest = [...view.sessions].sort((a2, b) => b.lastTs.localeCompare(a2.lastTs))[0];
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
function readRegistry(path2) {
  try {
    const text4 = readFileSync17(path2, "utf8");
    const events = parseRegistry(text4);
    const skipped = text4.split("\n").filter((l2) => l2.trim()).length - events.length;
    return { events, source: { status: skipped && !events.length ? "error" : "ok", count: events.length, ...skipped ? { detail: `${skipped} invalid lines skipped` } : {} } };
  } catch (e) {
    return { events: [], source: sourceFailure(e) };
  }
}
function readLeases(path2) {
  try {
    const names = readdirSync11(path2).filter((n3) => n3.endsWith(".json"));
    const leases2 = [];
    let skipped = 0;
    for (const name of names) {
      try {
        const parsed = parseLeases([readFileSync17(join32(path2, name), "utf8")]);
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
  await probeInBatches([...new Set(leases2.map((l2) => l2.pid))], async (pid) => {
    try {
      const result3 = await ctx.run("ps", ["-p", String(pid)], { timeoutMs: 2e3 });
      if (result3.code === 1 && !result3.timedOut) return;
      alive3.add(pid);
      if (result3.code !== 0 || result3.timedOut) return;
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
  const dir = join32(ctx.piAgentDir, "issue-work");
  const registry3 = readRegistry(join32(dir, "registry.jsonl"));
  const { leases: leases2, source } = readLeases(join32(dir, "sessions"));
  for (const lease of leases2) if (lease.cwd) {
    try {
      lease.cwd = ctx.realpath(lease.cwd);
    } catch {
    }
  }
  return { events: registry3.events, leases: leases2, liveness: await probeLeases(leases2, ctx), sources: { registry: registry3.source, leases: source } };
}
var RECENT_DAYS, DAY_MS, REPO_RE, issueKey, holding, short, inWindow, windowDays;
var init_issue_register = __esm({
  "src/lanes/issue-register.ts"() {
    init_config();
    init_processes();
    RECENT_DAYS = 14;
    DAY_MS = 864e5;
    REPO_RE = /^(?!\.+\/)[A-Za-z0-9_.-]+\/(?!\.+$)[A-Za-z0-9_.-]+$/;
    issueKey = (repo, issue) => `${repo.toLowerCase()}#${issue}`;
    holding = (state2) => state2 === "in-progress" || state2 === "in-review";
    short = (id) => id.slice(0, 12);
    inWindow = (ts, now, days) => ts !== void 0 && Date.parse(ts) >= now.getTime() - days * DAY_MS;
    windowDays = (days = RECENT_DAYS) => Math.max(1, Math.min(90, Number.isFinite(days) ? Math.trunc(days) : RECENT_DAYS));
  }
});

// src/lanes/roster.ts
import { readFileSync as readFileSync18, readdirSync as readdirSync12, statSync as statSync9 } from "node:fs";
import { join as join33 } from "node:path";
function readJsonDir(dir, valid) {
  try {
    const names = readdirSync12(dir).filter((n3) => n3.endsWith(".json"));
    const values = [];
    let skipped = 0;
    for (const name of names) {
      try {
        const value = JSON.parse(readFileSync18(join33(dir, name), "utf8"));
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
    const names = readdirSync12(dir).filter((n3) => n3.endsWith(".status"));
    let skipped = 0;
    for (const name of names) {
      try {
        values.set(name.slice(0, -7), readFileSync18(join33(dir, name), "utf8").split(/\r?\n/)[0]);
      } catch {
        skipped++;
      }
    }
    return { values, source: { status: skipped ? "error" : "ok", count: values.size, ...skipped ? { detail: `${skipped} unreadable status files` } : {} } };
  } catch (e) {
    return { values, source: sourceFailure(e) };
  }
}
async function readMessages(c2, root, ctx) {
  try {
    statSync9(expand(c2.messages.dir, c2, root, ctx.home));
    const values = await backendFor(c2, ctx, root).list();
    return { values, source: { status: "ok", count: values.length } };
  } catch (e) {
    return { values: [], source: sourceFailure(e) };
  }
}
function canonical2(path2, ctx) {
  try {
    return ctx.realpath(path2);
  } catch {
    return path2;
  }
}
function rosterSeeds(c2, root, ctx) {
  return [
    { id: c2.coordinator.id, cwd: canonical2(expand(c2.coordinator.cwd, c2, root, ctx.home), ctx), role: "coordinator" },
    ...c2.lanes.map((l2) => ({ ...l2, cwd: canonical2(laneDir(l2, c2, root, ctx), ctx), retired: Boolean(l2.retired || l2.closed) }))
  ];
}
async function readRoster(c2, root, ctx, register2) {
  const data = register2 ?? await readIssueRegister(ctx);
  const processes = await runningPiChecked(ctx);
  const registrations = readRegistrations(root, registrationCutoff(c2, ctx.now()));
  const checkedRegistrations = checkRegistrations(registrations.values, processes, ctx);
  const parents = await registrationParents(checkedRegistrations, ctx);
  const orch = join33(ctx.home, ".pi/orch");
  const heartbeats = readJsonDir(join33(orch, "heartbeats"), (v) => v && Number.isInteger(v.pid) && typeof v.at === "string" && Number.isFinite(Date.parse(v.at)));
  const sessions = readJsonDir(join33(orch, "sessions"), (v) => v && Number.isInteger(v.pid) && (v.id === void 0 || typeof v.id === "string"));
  const assignments = readJsonDir(join33(orch, "assignments"), (v) => v && typeof v === "object");
  const statusDir = ctx.env.LANE_STATUS_DIR || (c2.messages.dir ? join33(expand(c2.messages.dir, c2, root, ctx.home), "status") : join33(ctx.piAgentDir, "lane-status"));
  const statuses = readStatuses(statusDir);
  const messages2 = await readMessages(c2, root, ctx);
  const lanes = rosterSeeds(c2, root, ctx);
  const idle2 = /* @__PURE__ */ new Map();
  for (const cwd of /* @__PURE__ */ new Set([...lanes.map((l2) => l2.cwd), ...livePiProcesses(processes.procs, data).map((p) => p.cwd)])) idle2.set(cwd, idleMinutes(cwd, ctx, { mainOnly: true }) ?? null);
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
    broadcast: c2.messages.broadcast,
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
function fresh2(h2, now) {
  return Boolean(h2 && Date.parse(h2.at) >= now.getTime() - HEARTBEAT_STALE_MIN * 6e4);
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
  for (const record3 of input.registrations ?? []) {
    let row = rows.find((row2) => row2.lane === record3.id);
    if (!row) {
      row = { ...emptyRow(record3.id, "launched"), worktree: record3.cwd };
      rows.push(row);
    }
    if (!record3.alive || row[attributedProcess]) continue;
    if ([...attributions.values()].filter((value) => value.process.cwd === record3.cwd).length > 1) row.notes.push("ambiguous cwd");
  }
}
function processRows(input, attributions) {
  const seeds = input.lanes.map((l2) => ({ ...emptyRow(l2.id, "registered"), repo: l2.repo ?? null, worktree: l2.cwd, branch: l2.branch ?? null, evidence: ["lanes.json"] }));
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
  events.forEach((event, order3) => {
    const previous = latest.get(event.sessionId);
    if (!previous || event.ts > previous.event.ts) latest.set(event.sessionId, { event, order: order3 });
  });
  let order2 = 0;
  for (const view of views.values()) for (const touch of view.sessions) {
    if (!holding(touch.lastState)) continue;
    const claims = held.get(touch.sessionId) ?? [];
    claims.push({ issue: { repo: view.repo, number: view.issue, state: touch.lastState, holder: true }, ts: touch.lastTs, order: order2++ });
    held.set(touch.sessionId, claims);
  }
  return { views, latest, held };
}
function joinIssue(row, sessions, input, registry3) {
  const latest = sessions.flatMap((id) => registry3.latest.get(id) ?? []).sort((a2, b) => b.event.ts.localeCompare(a2.event.ts) || a2.order - b.order)[0]?.event;
  const claims = sessions.flatMap((id) => registry3.held.get(id) ?? []).sort((a2, b) => b.ts.localeCompare(a2.ts) || a2.order - b.order);
  row[heldClaims] = claims.map((c2) => c2.issue);
  if (claims.length) row.issue = claims[0].issue;
  else if (latest) {
    const touch = registry3.views.get(issueKey(latest.repo, latest.issue))?.sessions.find((s) => s.sessionId === latest.sessionId);
    row.issue = { repo: latest.repo, number: latest.issue, state: touch?.lastState ?? "unknown", holder: false };
  } else {
    const seed = input.lanes.find((l2) => l2.id === row.lane);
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
function heartbeatEvidence(row, h2, now) {
  const current = fresh2(h2, now);
  if (h2) {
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
function activeState(row, line, h2, now) {
  const held = suppressedState(line, row, now);
  if (held) return held;
  if (parseStatus(line).kind === "working") return "working";
  if (fresh2(h2, now)) {
    if (h2?.state === "working") return "working";
  } else row.notes.push("no heartbeat");
  return "idle";
}
function discoveryUnknown(row, input, heartbeatFresh) {
  if (input.processes.ok || heartbeatFresh || row.evidence.includes("lease")) return false;
  row.notes.push("processes unavailable");
  return true;
}
function stateOf(row, input, now) {
  const seed = input.lanes.find((l2) => l2.id === row.lane);
  const line = input.statuses.get(row.lane);
  if (line) row.evidence.push("status-file");
  const h2 = row[attributedProcess]?.heartbeat;
  const heartbeatFresh = heartbeatEvidence(row, h2, now);
  if (seed?.retired || parseStatus(line).kind === "closed") return "retired";
  const registered = row.evidence.includes("registration");
  const live = row.pid !== null || row.evidence.includes("lease") || heartbeatFresh || registered;
  const ended = registrationState(row, input);
  if (!live && ended) return ended;
  if (!registered && discoveryUnknown(row, input, heartbeatFresh)) return "unknown";
  if (!live) return seed ? "stopped" : "unknown";
  return activeState(row, line, h2, now);
}
function indexMessage(index, key, message) {
  const latest = index.get(key) ?? [];
  const sameSender = latest.findIndex((m2) => m2.from === message.from);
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
  const group = input.lanes.find((l2) => l2.id === row.lane)?.group;
  const recipients = [row.lane, "ALL", input.broadcast, ...group ? [group] : []];
  row.lastInbound = lastMessage(recipients.flatMap((id) => (index.inbound.get(id) ?? []).filter((m2) => m2.from !== row.lane)), now);
  row.lastOutbound = lastMessage([...index.outbound.get(row.lane) ?? []], now);
  if (row.lastInbound || row.lastOutbound) row.evidence.push("messages");
}
function messageRows(rows, input, index) {
  const reserved = /* @__PURE__ */ new Set(["", "ALL", "BCAST", input.broadcast, ...input.lanes.flatMap((l2) => l2.group ? [l2.group] : [])]);
  const known = new Set(rows.map((r2) => r2.lane));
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
  return { rows: rows.sort((a2, b) => a2.lane.localeCompare(b.lane)), sources: input.sources };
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
      const issue = [...row[heldClaims] ?? [], ...row.issue ? [row.issue] : []].find((i2) => issueMatches(i2, selection.issue));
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
  return rows.find((r2) => r2.identity !== "unregistered" && !["retired", "stopped", "unknown"].includes(r2.state) && sessionsForRow(r2).some((id) => sessionIds.includes(id)));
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
  const candidates = rows.filter((r2) => repo && repoMatches(r2.repo, repo) && r2.state === "idle" && r2[attributedProcess] !== void 0 && !r2.issue?.holder && r2.identity !== "unregistered");
  const roleRank = (r2) => input.lanes.find((l2) => l2.id === r2.lane)?.role === "repo-orch" ? 1 : 0;
  candidates.sort((a2, b) => roleRank(a2) - roleRank(b) || (b.idleMinutes ?? -1) - (a2.idleMinutes ?? -1) || a2.lane.localeCompare(b.lane));
  return candidates.length ? { target: candidates[0].lane, rule: "idle-in-repo", reason: "longest idle lane in repository (ties by lane id; workers before repo orchestrator)" } : { target: null, rule: "start-lane", reason: `no live lane for ${repo ?? "matching repositories"}` };
}
var HEARTBEAT_STALE_MIN, heldClaims, attributedProcess, messageOrder;
var init_roster = __esm({
  "src/lanes/roster.ts"() {
    init_backend();
    init_config();
    init_issue_register();
    init_processes();
    init_sessions();
    init_status_line();
    init_registration();
    HEARTBEAT_STALE_MIN = 15;
    heldClaims = /* @__PURE__ */ Symbol("held claims");
    attributedProcess = /* @__PURE__ */ Symbol("attributed process");
    messageOrder = (a2, b) => b.at.getTime() - a2.at.getTime() || b.name.localeCompare(a2.name);
  }
});

// src/lanes/registration.ts
import { lstatSync as lstatSync4, mkdirSync as mkdirSync10, readFileSync as readFileSync19, readdirSync as readdirSync13, renameSync as renameSync4, unlinkSync as unlinkSync3, writeFileSync as writeFileSync8 } from "node:fs";
import { randomUUID as randomUUID4 } from "node:crypto";
import { join as join34 } from "node:path";
function registrationPath(root, id) {
  if (!validId(id)) throw new Error("invalid registration id");
  return join34(registrationDir(root), `${id}.json`);
}
function writeRegistration(root, record3) {
  const path2 = registrationPath(root, record3.id);
  const dir = registrationDir(root);
  mkdirSync10(dir, { recursive: true });
  const tmp = join34(dir, `.${record3.id}-${randomUUID4()}.tmp`);
  writeFileSync8(tmp, `${JSON.stringify(record3)}
`, { flag: "wx" });
  renameSync4(tmp, path2);
}
function retireRegistration(root, id, at) {
  const record3 = JSON.parse(readFileSync19(registrationPath(root, id), "utf8"));
  writeRegistration(root, { ...record3, retiredAt: at });
}
async function registerSession(root, input, ctx) {
  if (!validId(input.id)) throw new UsageError("invalid registration id");
  const existing = readRegistrations(root).values.find((record3) => record3.id === input.id);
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
  let record3;
  try {
    record3 = JSON.parse(readFileSync19(registrationPath(root, id), "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") throw new Error(`${id} not registered`);
    throw e;
  }
  if (!record3.retiredAt) retireRegistration(root, id, ctx.now().toISOString());
}
function parseableAt(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}
function validRegistration(value) {
  if (!value || typeof value.id !== "string" || typeof value.cwd !== "string") return false;
  if (!Number.isInteger(value.pid) || value.pid <= 0 || !parseableAt(value.startedAt)) return false;
  return value.retiredAt === void 0 || parseableAt(value.retiredAt);
}
function registrationCutoff(c2, now) {
  return now.getTime() - (c2.messages.retention?.maxAgeDays ?? 14) * 864e5;
}
function expiredRegistration(record3, cutoff) {
  return record3.retiredAt !== void 0 && Date.parse(record3.retiredAt) < cutoff;
}
function readRegistrations(root, cutoff = -Infinity) {
  const result3 = readJsonDir(registrationDir(root), validRegistration);
  result3.values = result3.values.filter((record3) => !expiredRegistration(record3, cutoff));
  result3.source.count = result3.values.length;
  return result3;
}
function registrationFiles(root) {
  try {
    for (const dir of [join34(root, ".state"), registrationDir(root)]) {
      const info = lstatSync4(dir);
      if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`not a regular directory: ${dir}`);
    }
    return readdirSync13(registrationDir(root)).filter((name) => !name.startsWith(".") && name.endsWith(".json")).map((name) => join34(registrationDir(root), name));
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
}
function expiredRegistrationFile(path2, cutoff) {
  try {
    if (!lstatSync4(path2).isFile()) return false;
    const record3 = JSON.parse(readFileSync19(path2, "utf8"));
    return validRegistration(record3) && expiredRegistration(record3, cutoff);
  } catch {
    return false;
  }
}
function pruneRegistrations(root, cutoff, dryRun = false) {
  for (const path2 of registrationFiles(root)) if (expiredRegistrationFile(path2, cutoff) && !dryRun) unlinkSync3(path2);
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
  return records.map((record3) => {
    let cwd = record3.cwd;
    try {
      cwd = ctx.realpath(cwd);
    } catch {
    }
    const alive3 = !record3.retiredAt && (ctx.pidAlive ?? pidAlive)(record3.pid) && (cwds.has(cwd) || !processes.ok);
    return { ...record3, cwd, alive: Boolean(alive3) };
  });
}
async function registrationParents(records, ctx) {
  if (!records.some((record3) => record3.alive)) return void 0;
  try {
    const result3 = await ctx.run("ps", ["-A", "-o", "pid=,ppid="], { timeoutMs: 1e4 });
    if (result3.code !== 0 || result3.timedOut) return void 0;
    const parents = /* @__PURE__ */ new Map();
    for (const line of result3.stdout.split("\n")) {
      const match = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
      if (match) parents.set(Number(match[1]), Number(match[2]));
    }
    return result3.stdout.trim() && !parents.size ? void 0 : parents;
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
  return input.heartbeats.filter((heartbeat) => heartbeat.pid === process2.pid).sort((a2, b) => b.at.localeCompare(a2.at))[0];
}
function attributeExactPids(build) {
  for (const process2 of build.processes) {
    const record3 = build.records.find((record4) => record4.pid === process2.pid);
    if (record3) build.identities.set(process2.pid, { identity: record3.id, source: "registration-pid" });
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
    const record3 = wrappers.get(parent);
    if (record3) return record3;
    pid = parent;
  }
  return void 0;
}
function wrapperRecords(build) {
  const piPids2 = new Set(build.processes.map((process2) => process2.pid));
  return build.records.filter((record3) => !piPids2.has(record3.pid));
}
function attributeDescendants(build) {
  const parents = build.input.registrationParents;
  if (!parents) return;
  const wrappers = new Map(wrapperRecords(build).map((record3) => [record3.pid, record3]));
  for (const process2 of build.processes) {
    if (build.identities.has(process2.pid)) continue;
    const record3 = wrapperAncestor(process2, wrappers, parents);
    if (record3) build.identities.set(process2.pid, { identity: record3.id, source: "registration-descendant" });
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
  for (const record3 of wrapperRecords(build)) {
    if ([...build.identities.values()].some((attribution) => attribution.identity === record3.id)) continue;
    const candidates = build.processes.filter((process2) => !build.identities.has(process2.pid) && process2.cwd === record3.cwd);
    if (candidates.length !== 1) continue;
    build.identities.set(candidates[0].pid, { identity: record3.id, source: "registration-cwd" });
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
    records: (input.registrations ?? []).filter((record3) => record3.alive && !record3.retiredAt),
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
  const record3 = input.registrations?.find((r2) => r2.id === row.lane);
  if (!record3) return;
  row.worktree ??= record3.cwd;
  if (record3.alive) row.evidence.push("registration");
  else row.notes.push(record3.retiredAt ? `session ended ${record3.retiredAt}` : "registration stale (no exit recorded)");
}
function registrationState(row, input) {
  if (row.pid !== null || row.evidence.includes("lease") || row.evidence.includes("heartbeat(fresh)")) return void 0;
  const record3 = input.registrations?.find((r2) => r2.id === row.lane);
  if (!record3 || record3.alive) return void 0;
  return record3.retiredAt && !input.lanes.some((l2) => l2.id === row.lane) ? "retired" : "stopped";
}
var registrationDir;
var init_registration = __esm({
  "src/lanes/registration.ts"() {
    init_config();
    init_processes();
    init_names();
    init_roster();
    registrationDir = (root) => join34(root, ".state/roster");
  }
});

// src/lanes/retention.ts
import { closeSync as closeSync2, copyFileSync as copyFileSync2, lstatSync as lstatSync5, mkdirSync as mkdirSync11, openSync as openSync2, readdirSync as readdirSync14, renameSync as renameSync5, unlinkSync as unlinkSync4, utimesSync } from "node:fs";
import { join as join35 } from "node:path";
function stat(path2) {
  try {
    return lstatSync5(path2);
  } catch (e) {
    if (e.code === "ENOENT") return void 0;
    throw e;
  }
}
function messages(dir) {
  const info = stat(dir);
  if (!info) return [];
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`not a regular directory: ${dir}`);
  return readdirSync14(dir).flatMap((name) => {
    const parsed = parseMessageName(name);
    if (!parsed || name.startsWith(".")) return [];
    const path2 = join35(dir, name);
    const info2 = stat(path2);
    return info2?.isFile() ? [{ name, path: path2, info: info2, ...parsed, at: info2.mtime }] : [];
  });
}
function unread(m2, c2, dir) {
  const broadcast = addressed2(m2, "ALL") || addressed2(m2, c2.messages.broadcast);
  return [{ id: c2.coordinator.id, group: null }, ...c2.lanes].some(({ id, group }) => {
    if (!broadcast && ![id, ...group ? [group] : []].some((recipient2) => addressed2(m2, recipient2))) return false;
    const marker = stat(join35(dir, `${id}-inbox.marker`));
    return marker?.isFile() === true && marker.mtimeMs < m2.info.mtimeMs;
  });
}
function archive2(m2, dir) {
  mkdirSync11(dir, { recursive: true });
  const target = join35(dir, m2.name);
  try {
    closeSync2(openSync2(target, "wx"));
  } catch (e) {
    if (e.code === "EEXIST") return false;
    throw e;
  }
  try {
    try {
      renameSync5(m2.path, target);
    } catch (e) {
      if (e.code !== "EXDEV") throw e;
      copyFileSync2(m2.path, target);
      utimesSync(target, m2.info.atime, m2.info.mtime);
      unlinkSync4(m2.path);
    }
  } catch (e) {
    unlinkSync4(target);
    throw e;
  }
  return true;
}
function prune(c2, root, ctx, dryRun = false) {
  const counts2 = { archived: 0, deleted: 0, skippedUnread: 0, skippedCollision: 0, kept: 0, archiveExpired: 0 };
  const dir = expand(c2.messages.dir, c2, root, ctx.home);
  pruneRegistrations(root, registrationCutoff(c2, ctx.now()), dryRun);
  const r2 = c2.messages.retention;
  if (!r2 || r2.mode === "keep" && r2.archiveMaxAgeDays === null) {
    counts2.kept = messages(dir).length;
    return counts2;
  }
  const destination = archiveDir(c2, root, ctx.home);
  const destinationInfo = stat(destination);
  if (destinationInfo && (!destinationInfo.isDirectory() || destinationInfo.isSymbolicLink())) throw new Error(`not a regular directory: ${destination}`);
  const now = ctx.now().getTime();
  if (r2.archiveMaxAgeDays !== null) {
    for (const m2 of messages(destination)) {
      if (m2.info.mtimeMs >= now - r2.archiveMaxAgeDays * DAY) continue;
      if (!dryRun) unlinkSync4(m2.path);
      counts2.archiveExpired++;
    }
  }
  for (const m2 of messages(dir)) {
    if (r2.mode === "keep" || m2.info.mtimeMs >= now - r2.maxAgeDays * DAY) {
      counts2.kept++;
      continue;
    }
    if (r2.keepUnread && unread(m2, c2, dir)) {
      counts2.skippedUnread++;
      continue;
    }
    if (r2.mode === "delete") {
      if (!dryRun) unlinkSync4(m2.path);
      counts2.deleted++;
      continue;
    }
    const target = stat(join35(destination, m2.name));
    const expired = target?.isFile() && r2.archiveMaxAgeDays !== null && target.mtimeMs < now - r2.archiveMaxAgeDays * DAY;
    if (target && !(dryRun && expired) || !dryRun && !archive2(m2, destination)) {
      counts2.skippedCollision++;
      continue;
    }
    counts2.archived++;
  }
  return counts2;
}
function messagesPrune(opts, c2, root, ctx) {
  if (opts.legacy) return pruneLegacy({ opts, config: c2, root, ctx }, { stat, archive: archive2 });
  if (opts.apply || opts["legacy-age"]) throw new UsageError("--apply and --legacy-age require --legacy");
  const counts2 = prune(c2, root, ctx, opts["dry-run"] === "true");
  ctx.out(opts.json === "true" ? JSON.stringify(counts2) : `archived: ${counts2.archived}, deleted: ${counts2.deleted}, skipped (unread): ${counts2.skippedUnread}, skipped (collision): ${counts2.skippedCollision}, kept: ${counts2.kept}, archive-expired: ${counts2.archiveExpired}`);
  return 0;
}
var DAY;
var init_retention = __esm({
  "src/lanes/retention.ts"() {
    init_backend();
    init_config();
    init_names();
    init_legacy_prune();
    init_registration();
    DAY = 864e5;
  }
});

// src/lanes/commands/start.ts
import { existsSync as existsSync13, statSync as statSync10 } from "node:fs";
async function start(id, opts, c2, root, ctx) {
  rejectRetired(id, c2);
  const { coordinator, lane, cwd } = laneTarget(id, c2, root, ctx);
  const prompt = expand(coordinator ? c2.coordinator.prompt : lane.prompt, c2, root, ctx.home);
  if (!existsSync13(cwd) || !statSync10(cwd).isDirectory()) throw new Error(`cwd not found: ${cwd}`);
  if (!existsSync13(prompt) || !statSync10(prompt).isFile()) throw new Error(`prompt not found: ${prompt}`);
  const duplicate = (await runningPi(ctx)).find((p) => p.cwd === ctx.realpath(cwd));
  if (duplicate) throw new Error(`already running in ${cwd} (pid ${duplicate.pid}); not starting a second session`);
  if (!coordinator || !c2.launch.preapproveMcp) await preapprove(ctx, cwd, c2.launch.preapproveMcp);
  const requestedBackend = opts.terminal || c2.terminal.backend;
  const backend = detectBackend(requestedBackend, ctx);
  let wrapper = ctx.which(c2.launch.wrapper);
  if (!wrapper) {
    wrapper = ctx.which("pi");
    if (wrapper) ctx.err("pi-session not found; starting pi directly (no relaunch after a context handoff)");
    else if (backend === "print") {
      wrapper = c2.launch.wrapper;
      ctx.err(`${c2.launch.wrapper} and pi not found; printing the command only`);
    } else throw new Error("pi not found");
  }
  if (c2.messages.retention?.auto) {
    try {
      prune(c2, root, ctx);
    } catch (e) {
      ctx.err(`warning: message prune failed: ${e.message.replace(/\s+/g, " ")}`);
    }
  }
  const command = launchCommand(c2, root, cwd, coordinator ? c2.coordinator.id : id, prompt, wrapper, expand(c2.messages.dir, c2, root, ctx.home), ctx.launcher, opts);
  if (backend === "print" && requestedBackend !== "print") {
    ctx.err(`Terminal backend ${requestedBackend}: no supported backend available; nothing was launched. Run the printed command manually.`);
    ctx.out(command);
    return 1;
  }
  return terminalBackend(backend).start(ctx, { id: coordinator ? c2.coordinator.id : id, cwd, command });
}
function rejectRetired(id, c2) {
  if (c2.lanes.find((l2) => l2.id === id)?.retired) throw new Error(`lane ${id} is retired; add a fresh lane instead`);
}
var init_start = __esm({
  "src/lanes/commands/start.ts"() {
    init_config();
    init_sessions();
    init_processes();
    init_retention();
    init_preapprove();
    init_terminal();
  }
});

// src/lanes/admission.ts
import { lstatSync as lstatSync6, mkdirSync as mkdirSync12, readFileSync as readFileSync20, readdirSync as readdirSync15, renameSync as renameSync6, rmdirSync, unlinkSync as unlinkSync5, writeFileSync as writeFileSync9 } from "node:fs";
import { basename as basename5, join as join36 } from "node:path";
import { randomUUID as randomUUID5 } from "node:crypto";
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
  if (!Array.isArray(rows) || rows.length > 2e4 || rows.some((r2) => !Number.isSafeInteger(r2.pid) || r2.pid < 1 || !Number.isSafeInteger(r2.ppid) || r2.ppid < 0 || typeof r2.pi !== "boolean" || r2.pi && !r2.cwd) || new Set(rows.map((r2) => r2.pid)).size !== rows.length) {
    throw new Error("admission inventory malformed or identity unavailable");
  }
  const unreadable = rows.find((r2) => typeof r2.start !== "string" || !r2.start.trim());
  if (unreadable) throw new StartUnavailable(unreadable.pid);
  return rows;
}
async function nativeInventory(ctx) {
  const result3 = await ctx.run("ps", ["-A", "-o", "pid=,ppid=,lstart=,comm="], { timeoutMs: 4e3, env: { TZ: "UTC", LC_ALL: "C" } });
  if (result3.code !== 0 || result3.timedOut || !result3.stdout.trim()) throw new Error("admission inventory unavailable");
  const rows = [];
  for (const line of result3.stdout.trim().split("\n")) {
    const m2 = /^(\d+)\s+(\d+)\s+(\S+\s+\S+\s+\d+\s+\d+:\d+:\d+\s+\d+)\s+(.+)$/.exec(line.trim());
    if (!m2) throw unreadableProcess(line);
    const row = { pid: Number(m2[1]), ppid: Number(m2[2]), start: m2[3].replace(/\s+/g, " "), pi: basename5(m2[4]) === "pi" };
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
function privateDir(path2) {
  mkdirSync12(path2, { recursive: true, mode: 448 });
  const stat2 = lstatSync6(path2);
  if (!stat2.isDirectory() || (stat2.mode & 63) !== 0) throw new Error("admission directory must be private and not a symlink");
}
async function locked(dir, work) {
  privateDir(dir);
  const lock = join36(dir, "lock");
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
  const v = JSON.parse(readFileSync20(file, "utf8"));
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
    at = rows.find((r2) => r2.pid === at.ppid);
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
  return readdirSync15(dir).filter((n3) => n3.endsWith(".json")).map((n3) => {
    const file = join36(dir, n3);
    return { file, lease: readLease(file) };
  });
}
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
function formatStartUtc(d) {
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${d.getUTCFullYear()}`;
}
function legacyStartUtc(start2) {
  if (!LSTART.test(start2)) return void 0;
  const d = new Date(start2);
  if (Number.isNaN(d.getTime())) return void 0;
  return formatStartUtc(d);
}
function ownerStartMillis({ owner: { start: start2 }, version: version3 }) {
  if (!LSTART.test(start2)) return NaN;
  const utc = /* @__PURE__ */ new Date(`${start2} UTC`);
  if (formatStartUtc(utc) !== start2.replace(/ +/g, " ")) return NaN;
  if (version3 === 2) return utc.getTime();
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
    const row = id && rows.find((r2) => r2.pid === id.pid);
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
  const dir = join36(ctx.piAgentDir, "lanes-admission");
  const lease = await locked(dir, async () => {
    const entries = registry2(dir);
    const rows = await leaseInventory(ctx, entries);
    const owner = rows.find((r2) => r2.pid === process.pid);
    if (!owner) throw new Error("admission controller identity unavailable");
    const active = leases(entries, rows, ctx);
    const pis = rows.filter((r2) => r2.pi);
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
    const file2 = join36(dir, `${value.token}.json`);
    store(file2, value);
    try {
      await beforeLaunch?.();
    } catch (e) {
      unlinkSync5(file2);
      throw e;
    }
    return value;
  });
  const file = join36(dir, `${lease.token}.json`);
  return {
    async child(pid) {
      return locked(dir, async () => {
        const row = (await inventory2(ctx)).find((r2) => r2.pid === pid);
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
var StartUnavailable, pause, MOVE_LEASE, DAYS, MONTHS, two, LSTART, HOUR_MS;
var init_admission = __esm({
  "src/lanes/admission.ts"() {
    StartUnavailable = class extends Error {
      pid;
      constructor(pid) {
        super(`admission inventory: start time unavailable for pid ${pid}`);
        this.pid = pid;
      }
    };
    pause = (ms) => new Promise((done) => setTimeout(done, ms));
    MOVE_LEASE = "confirm neither the recorded owner nor any child is still running, then move this lease out of the admission directory";
    DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    two = (n3) => String(n3).padStart(2, "0");
    LSTART = /^[A-Z][a-z]{2} [A-Z][a-z]{2} +\d{1,2} \d{2}:\d{2}:\d{2} \d{4}$/;
    HOUR_MS = 60 * 60 * 1e3;
  }
});

// src/lanes/trust.ts
import { existsSync as existsSync14 } from "node:fs";
import { join as join37, sep as sep2 } from "node:path";
function approveProjectTrust(c2, root, target, ctx) {
  try {
    const lane = target.lane;
    if (c2.launch.approveProjectTrust !== true || target.coordinator || !lane || lane.retired) return false;
    if (!lane.repo || lane.cwd !== void 0) return false;
    const base = ctx.realpath(expand(c2.worktreesDir, c2, root, ctx.home));
    const expected = join37(base, lane.worktree), actual = ctx.realpath(target.cwd);
    return actual === expected && actual.startsWith(base + sep2);
  } catch {
    return false;
  }
}
function hasProjectFiles(cwd) {
  return PROJECT_FILES.some((f) => existsSync14(join37(cwd, f)));
}
var PROJECT_FILES;
var init_trust = __esm({
  "src/lanes/trust.ts"() {
    init_config();
    PROJECT_FILES = [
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
  }
});

// src/lanes/commands/run.ts
import { spawn as spawn2 } from "node:child_process";
import { constants as constants2 } from "node:os";
import { existsSync as existsSync15, statSync as statSync11 } from "node:fs";
import { join as join38 } from "node:path";
function nativeSpawn(exe, args, options) {
  const child = spawn2(exe, args, { ...options, stdio: "inherit", shell: false });
  const done = new Promise((resolve16, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve16({ code, signal }));
  });
  return { pid: child.pid ?? 0, done, signal: (signal) => {
    child.kill(signal);
  } };
}
async function run(id, opts, c2, root, ctx, beforeLaunch) {
  const target = laneTarget(id, c2, root, ctx);
  if (target.lane?.retired) throw new Error(`lane ${id} is retired; add a fresh lane instead`);
  if (!opts["from-handoff"] && parseStatus(await backendFor(c2, ctx, root).status(target.id)).kind === "closed") throw new Error(`lane ${id} is closed`);
  const prompt = expand(target.coordinator ? c2.coordinator.prompt : target.lane.prompt, c2, root, ctx.home);
  if (!existsSync15(target.cwd) || !statSync11(target.cwd).isDirectory()) throw new Error(`cwd not found: ${target.cwd}`);
  if (!existsSync15(prompt) || !statSync11(prompt).isFile()) throw new Error(`prompt not found: ${prompt}`);
  let wrapper = ctx.which(c2.launch.wrapper);
  if (!wrapper) {
    wrapper = ctx.which("pi");
    if (!wrapper) throw new Error("pi not found");
    ctx.err("pi-session not found; starting pi directly (no relaunch after a context handoff)");
  }
  if (!target.coordinator || !c2.launch.preapproveMcp) await preapprove(ctx, target.cwd, c2.launch.preapproveMcp);
  const lease = await admit(ctx, {
    root: ctx.realpath(root),
    cwd: ctx.realpath(target.cwd),
    id: target.id,
    pool: target.coordinator || ["repo-orch", "sub-orch"].includes(target.lane?.role ?? "") ? "orchestration" : "worker"
  }, beforeLaunch);
  const env = { ...ctx.env };
  for (const name of c2.launch.unsetEnv) delete env[name];
  const messages2 = expand(c2.messages.dir, c2, root, ctx.home);
  Object.assign(env, { PI_ORCH_ID: target.id, LANES_DIR: root, INBOX_DIR: messages2, LANE_STATUS_DIR: join38(messages2, "status") });
  const approve = approveProjectTrust(c2, root, target, ctx);
  if (approve) ctx.out(`project trust approved for ${target.cwd} (launch.approveProjectTrust)`);
  else if (!target.coordinator && !c2.launch.approveProjectTrust && hasProjectFiles(target.cwd))
    ctx.out("pi will ask for project trust; set launch.approveProjectTrust to true in lanes.json to approve lanes-created worktrees");
  const model = target.coordinator ? c2.launch.coordinatorModel ?? DEFAULT_COORDINATOR_MODEL : target.lane?.model ?? c2.launch.laneModel ?? DEFAULT_LANE_MODEL;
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
  const identity2 = new Promise((resolve16) => {
    verified = resolve16;
  });
  const handlers = /* @__PURE__ */ new Map();
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    const handler = () => {
      void identity2.then(async (start2) => {
        if (settled) return;
        if (start2) {
          const rows = await inventory2(ctx);
          if (settled) return;
          const row = rows.find((r2) => r2.pid === child.pid);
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
  let result3;
  try {
    try {
      verified((await lease.child(child.pid)).start);
    } catch (e) {
      verified(void 0);
      ctx.err(e.message);
    }
    const completed = await outcome;
    if ("error" in completed) throw completed.error;
    result3 = completed.value;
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
  if (result3.signal) {
    if (!ctx.spawnInherited) process.kill(process.pid, result3.signal);
    return 128 + (constants2.signals[result3.signal] ?? 0);
  }
  return result3.code ?? 1;
}
var DEFAULT_COORDINATOR_MODEL, DEFAULT_LANE_MODEL;
var init_run = __esm({
  "src/lanes/commands/run.ts"() {
    init_admission();
    init_config();
    init_sessions();
    init_trust();
    init_preapprove();
    init_backend();
    init_status_line();
    init_registration();
    DEFAULT_COORDINATOR_MODEL = "anthropic/claude-opus-5-6";
    DEFAULT_LANE_MODEL = "anthropic/claude-sonnet-5-6";
  }
});

// src/lanes/commands/resume.ts
import { createHash as createHash5 } from "node:crypto";
import { join as join39, resolve as resolve9 } from "node:path";
import { existsSync as existsSync16, statSync as statSync12 } from "node:fs";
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
  return env.c.lanes.some((lane) => lane.id === value) ? join39(env.root, ".state/handoffs", `${value}.md`) : resolve9(env.ctx.cwd, value);
}
function sourceLane(snapshot, env) {
  const { c: c2, ctx, root } = env;
  const lanes = c2.lanes.filter((lane) => lane.repo === snapshot.repo && lane.branch === snapshot.branch);
  const source = lanes.find((lane) => ctx.realpath(laneDir(lane, c2, root, ctx)) === ctx.realpath(snapshot.worktree));
  if (!source) throw new UsageError("handoff does not match a configured lane worktree");
  return source;
}
function restoreLane(input, env) {
  const { c: c2 } = env;
  const { id, path: path2, source } = input;
  validateTarget({ id, source }, env);
  return { ...source, id, prompt: path2, retired: false, parent: activeParent(source, env) };
}
function validateTarget({ id, source }, { c: c2 }) {
  if (!validNewId(id) || [c2.coordinator.id, "ALL", c2.messages.broadcast].includes(id)) {
    throw new UsageError("invalid lane id");
  }
  if (id !== source.id && c2.lanes.some((lane) => lane.id === id)) throw new UsageError("resume target lane already exists");
}
function activeParent(source, { c: c2 }) {
  const parent = effectiveParent(source, c2);
  if (parent === c2.coordinator.id) return parent;
  if (c2.lanes.some((lane) => lane.id === parent && !lane.retired)) return parent;
  return c2.coordinator.id;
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
function handoffDigest(id, path2, { c: c2, root, ctx }, file = readContext(path2)) {
  return createHash5("sha256").update(JSON.stringify({
    id,
    root: ctx.realpath(root),
    c: c2,
    path: ctx.realpath(path2),
    handoff: file.digest,
    cwd: ctx.realpath(file.snapshot.worktree)
  })).digest("hex");
}
async function prepareHandoff(input, env) {
  const { c: c2, root, ctx } = env;
  const requested = filePath(input.opts["from-handoff"], env);
  const file = readContext(requested);
  const path2 = ctx.realpath(requested);
  const digest = handoffDigest(input.id, path2, env, file);
  const source = sourceLane(file.snapshot, env);
  await verifyWorktree(file.snapshot, env);
  const restored = restoreLane({ id: input.id, path: path2, source }, env);
  const lanes = c2.lanes.filter((lane) => lane.id !== input.id).concat(restored);
  const next = { ...c2, lanes };
  validate(next, root, ctx.home);
  if (handoffDigest(input.id, path2, env) !== digest) throw new Error("handoff launch changed; request a fresh start/resume");
  const opts = { ...input.opts, "from-handoff": path2, "handoff-digest": digest };
  return { next, opts, path: path2, digest, snapshot: file.snapshot };
}
async function fromHandoff(input, env) {
  const prepared = await prepareHandoff(input, env);
  return start(input.id, prepared.opts, prepared.next, env.root, env.ctx);
}
function requireWorktree(path2) {
  if (!existsSync16(path2) || !statSync12(path2).isDirectory()) throw new Error("handoff worktree missing");
}
var init_resume = __esm({
  "src/lanes/commands/resume.ts"() {
    init_config();
    init_names();
    init_context_format();
    init_tree();
    init_process();
    init_start();
    init_run();
  }
});

// src/lanes/commands/send.ts
import { readFileSync as readFileSync21 } from "node:fs";
import { resolve as resolve10 } from "node:path";
async function send(args, opts, c2, root, ctx) {
  const [recipient2, topic, file] = args;
  const from = validateMessage({ from: opts.from || ctx.env.PI_ORCH_ID, to: recipient2, topic, file }, opts);
  const deps = { c: c2, root, ctx };
  const to = await resolveRecipient(recipient2, deps);
  const refusal = await guardIssue(to, opts, deps);
  if (refusal) return refusal;
  let body = await messageBody(file, opts, ctx);
  if (!body.trim()) throw new UsageError("empty message body");
  if (opts.force !== void 0) body = `Ownership override (--force): ${opts.force}

${body}`;
  const target = route({ to, from, direct: opts.direct }, c2, ctx);
  ctx.out((await backendFor(c2, ctx, root).send({ from, to: target, topic, body })).path);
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
  if (file && file !== "-") return readFileSync21(resolve10(ctx.cwd, file), "utf8");
  return file === "-" || !ctx.stdinTTY ? await ctx.readStdin() : "";
}
async function liveRoster({ c: c2, root, ctx }) {
  try {
    const input = await readRoster(c2, root, ctx);
    const registered = new Set(input.registrations?.filter((r2) => r2.alive).map((r2) => r2.id));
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
function sharedPrefix(a2, b) {
  let length = 0;
  while (length < Math.min(a2.length, b.length) && a2[length] === b[length]) length++;
  return length;
}
function editDistance(a2, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i2 = 0; i2 < a2.length; i2++) {
    const current = [i2 + 1];
    for (let j = 0; j < b.length; j++) current.push(Math.min(current[j] + 1, previous[j + 1] + 1, previous[j] + Number(a2[i2] !== b[j])));
    previous = current;
  }
  return previous[b.length];
}
function closestLive(to, rows) {
  const target = to.toLowerCase();
  const ranked = rows.map((row) => ({ row, prefix: sharedPrefix(target, row.lane.toLowerCase()), distance: editDistance(target, row.lane.toLowerCase()) }));
  ranked.sort((a2, b) => b.prefix - a2.prefix || a2.distance - b.distance || Number(b.row.state === "idle") - Number(a2.row.state === "idle") || a2.row.lane.localeCompare(b.row.lane));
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
  const { c: c2, ctx } = deps;
  if (["ALL", c2.messages.broadcast, ...c2.lanes.map((l2) => l2.group)].includes(to)) return to;
  const live = await liveRoster(deps);
  const liveIds = live.rows.filter((row) => row.identity !== "unregistered").map((row) => row.lane);
  const ids = /* @__PURE__ */ new Set([c2.coordinator.id, ...c2.lanes.map((l2) => l2.id), ...live.registered, ...liveIds]);
  const canonical3 = matchingRecipient(to, ids);
  if (canonical3) return canonical3;
  if (!validId(to)) throw new UsageError("invalid to");
  ctx.err(`warning: unknown recipient ${to}; sending anyway`);
  const candidates = closestLive(to, live.rows);
  if (candidates) ctx.err(`closest live: ${candidates}`);
  return to;
}
function assignmentRepo(to, c2) {
  const lanes = c2.lanes.filter((l2) => l2.id === to && !l2.retired && !l2.closed);
  return lanes.length === 1 ? lanes[0].repo : void 0;
}
function concreteRecipient(to, c2) {
  if (["ALL", "BCAST", c2.messages.broadcast, ...c2.lanes.map((l2) => l2.group)].includes(to)) {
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
  const { c: c2, ctx } = deps;
  validateForce(opts);
  if (opts.issue === void 0) return 0;
  concreteRecipient(to, c2);
  const issue = parseIssue(opts.issue);
  const repo = issue.repo ?? assignmentRepo(to, c2);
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
  const conflicts2 = view.sessions.filter((s) => holding(s.lastState) && data.liveness.has(s.sessionId));
  if (conflicts2.length && conflicts2.every((s) => data.liveness.get(s.sessionId)?.status === "live" && sessions.includes(s.sessionId))) return void 0;
  const details = view.sessions.map((s) => `${s.sessionId}, branch ${s.branch ?? view.branch ?? "-"}, ${s.lastState ?? view.state}, ${age(s.lastTs, now)}`).join("; ");
  return `${ownership.reason}; ${details}`;
}
function route(input, c2, ctx) {
  const sender = c2.lanes.find((l2) => l2.id === input.from && !l2.retired);
  if (!routeToParent(input, sender, c2)) return input.to;
  const parent = effectiveParent(sender, c2);
  if (parent !== input.to) {
    const relationship = sender.repo ? `repo orchestrator of ${sender.repo}` : `parent of ${sender.id}`;
    ctx.err(`routed to ${parent} (${relationship}); --direct to bypass`);
    return parent;
  }
  return input.to;
}
function routeToParent(input, sender, c2) {
  if (input.direct || input.to !== c2.coordinator.id) return false;
  return Boolean(sender && sender.role !== "repo-orch");
}
var init_send = __esm({
  "src/lanes/commands/send.ts"() {
    init_backend();
    init_config();
    init_names();
    init_issue_register();
    init_roster();
  }
});

// src/lanes/commands/idle-check.ts
async function idleCheck(opts, c2, root, ctx) {
  const backend = backendFor(c2, ctx, root);
  const silent = [];
  for (const lane of c2.lanes) {
    const line = await backend.status(lane.id);
    if (parseStatus(line).kind === "closed" || suppressed(line, ctx.now())) continue;
    const { cwd } = laneTarget(lane.id, c2, root, ctx);
    const pid = await piIn(cwd, ctx);
    if (!pid || (await descendants2(ctx, pid)).some((s) => /\bpi-phase run\b/.test(s))) continue;
    const minutes2 = idleMinutes(cwd, ctx);
    if (minutes2 !== void 0 && minutes2 > Number(opts.minutes ?? c2.idle?.minutes ?? 75)) silent.push(`${lane.id}:${minutes2}m`);
  }
  if (!silent.length) return 1;
  ctx.out(`silent: ${silent.join(" ")}`);
  return 0;
}
var init_idle_check = __esm({
  "src/lanes/commands/idle-check.ts"() {
    init_backend();
    init_processes();
    init_sessions();
    init_status_line();
  }
});

// src/lanes/commands/nudge.ts
async function nudge(id, text4, opts, c2, root, ctx) {
  text4 = text4.replace(/[\x00-\x1f\x7f]/g, " ").trim();
  if (!text4 || text4.length > 2e3) throw new UsageError("nudge text must be between 1 and 2000 characters");
  const target = laneTarget(id, c2, root, ctx);
  const refuse = (why) => {
    ctx.err(`NOT SENT: ${why}`);
    return 3;
  };
  const kind = parseStatus(await backendFor(c2, ctx, root).status(target.id)).kind;
  if (kind === "closed") return refuse(`${target.id} is closed`);
  if (kind === "parked") return refuse(`${target.id} is parked; explicitly set working before nudging`);
  const pid = await piIn(target.cwd, ctx);
  if (!pid) return refuse(`no pi running in ${target.cwd}`);
  const tty = await ttyOf(ctx, pid);
  if (!tty) return refuse(`${target.id} has no tty`);
  if (!await foregroundPi(ctx, tty, pid, target.cwd)) return refuse(`no foreground pi on ${tty} (lane stopped or busy in a subshell)`);
  const backend = detectBackend(opts.terminal || c2.terminal.backend, ctx);
  if (backend === "print") {
    ctx.out(`nudge ${target.id} (tty ${tty}): type this into its pi session: ${text4}`);
    return 4;
  }
  if (await terminalBackend(backend).nudge(ctx, { tty, text: text4 }) !== "sent") return 4;
  ctx.out(`nudged ${target.id}`);
  return 0;
}
var init_nudge = __esm({
  "src/lanes/commands/nudge.ts"() {
    init_backend();
    init_config();
    init_processes();
    init_sessions();
    init_status_line();
    init_terminal();
  }
});

// src/lanes/joblogs.ts
import { closeSync as closeSync3, openSync as openSync3, readSync as readSync2, readdirSync as readdirSync16, statSync as statSync13 } from "node:fs";
import { join as join40 } from "node:path";
function parseWatches(text4) {
  return text4.split(/\r?\n/).flatMap((line) => {
    const [tag, label, until2, interval, ...check3] = line.split("|");
    if (tag !== "WATCH") return [];
    if (!label || !until2 || !/^\d+$/.test(interval) || Number(interval) <= 0 || !check3.join("|")) throw new Error("invalid WATCH line");
    return [{ label, until: until2, interval: Number(interval), check: check3.join("|") }];
  });
}
function chunk(path2, length, position) {
  const fd = openSync3(path2, "r");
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
    const dir = join40(jobs, day(date));
    let names;
    try {
      names = readdirSync16(dir);
    } catch (e) {
      if (e.code === "ENOENT") continue;
      throw e;
    }
    for (const name of names.filter((n3) => n3.endsWith(".log"))) {
      const path2 = join40(dir, name);
      const stat2 = statSync13(path2);
      if (!stat2.isFile() || !chunk(path2, Math.min(4096, stat2.size), 0).split("\n")[0].includes(watch2.check)) continue;
      const tail = chunk(path2, Math.min(65536, stat2.size), Math.max(0, stat2.size - 65536));
      const last = tail.split("\n").filter((s) => /^--- check .* exit \d+ ---$/.test(s)).at(-1);
      if (watch2.until === "success" && /exit 0 ---$/.test(last || "")) continue;
      if (now.getTime() - stat2.mtimeMs <= (watch2.interval + 90) * 1e3) return true;
    }
  }
  return false;
}
var init_joblogs = __esm({
  "src/lanes/joblogs.ts"() {
  }
});

// src/lanes/commands/resume-check.ts
import { existsSync as existsSync17, readFileSync as readFileSync22, statSync as statSync14 } from "node:fs";
import { join as join41 } from "node:path";
async function livePrs(text4, ctx) {
  if (!ctx.which("gh")) return;
  const refs = new Set(text4.match(/\bPR [A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#\d+/g));
  for (const ref of refs) {
    const [repo, n3] = ref.slice(3).split("#");
    let state2 = "unknown";
    const r2 = await ctx.run("gh", ["pr", "view", n3, "--repo", repo, "--json", "state,mergeStateStatus,headRefOid"], { timeoutMs: 3e4 });
    if (r2.code === 0) {
      try {
        const p = JSON.parse(r2.stdout);
        state2 = `${p.state} ${p.mergeStateStatus} ${String(p.headRefOid).slice(0, 9)}`;
      } catch {
      }
    }
    ctx.out(`LIVE    ${ref.slice(3)}: ${state2}`);
  }
}
async function resumeCheck(c2, root, ctx) {
  const now = ctx.now();
  let bad = false;
  ctx.out(`date: ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`);
  const watches = join41(root, "coordinator/WATCHES.md");
  if (!existsSync17(watches)) {
    ctx.out("MISSING coordinator/WATCHES.md");
    bad = true;
  } else for (const w of parseWatches(readFileSync22(watches, "utf8"))) {
    if (liveWatch(join41(ctx.piAgentDir, "jobs"), w, now)) ctx.out(`OK      watch: ${w.label}`);
    else {
      ctx.out(`MISSING watch: ${w.label} -> job_watch until=${w.until} interval=${w.interval} check from coordinator/WATCHES.md`);
      bad = true;
    }
  }
  const unread2 = await backendFor(c2, ctx, root).unread(c2.coordinator.id);
  if (unread2 === void 0) {
    ctx.out("MISSING inbox marker: the coordinator inbox watch has not run");
    bad = true;
  } else {
    const old = unread2.filter((m2) => now.getTime() - m2.at.getTime() > 3e5);
    for (const m2 of old) ctx.out(`UNREAD  inbox: ${m2.name}`);
    if (old.length) bad = true;
    else ctx.out("OK      inbox: no unread backlog");
  }
  const path2 = join41(root, "coordinator/NOW.md");
  if (!existsSync17(path2)) {
    ctx.out("MISSING coordinator/NOW.md");
    bad = true;
  } else {
    await livePrs(readFileSync22(path2, "utf8"), ctx);
    const age2 = Math.floor((now.getTime() - statSync14(path2).mtimeMs) / 6e4);
    if (age2 > 90) {
      ctx.out(`STALE   NOW.md not updated for ${age2} min`);
      bad = true;
    }
  }
  const questions = join41(ctx.piAgentDir, "local-packages/pi-questions/dist/cli.js");
  if (existsSync17(questions)) {
    const r2 = await ctx.run(process.execPath, [questions, "list", "--all"], { timeoutMs: 15e3 });
    for (const line of r2.stdout.split("\n").filter((s) => /^Q-\d+/.test(s))) ctx.out(`OPEN    ${line}`);
  }
  return bad ? 1 : 0;
}
var init_resume_check = __esm({
  "src/lanes/commands/resume-check.ts"() {
    init_backend();
    init_joblogs();
  }
});

// src/lanes/stale-check.ts
function usableChecks(checks2, head) {
  if (!checks2.check_runs.length) return false;
  if (checks2.total_count > checks2.check_runs.length) return false;
  return checks2.check_runs.every(completedCheck) && checks2.check_runs.every((check3) => check3.head_sha === head);
}
async function api(ctx, path2, budget) {
  if (budget.remaining-- <= 0) throw new Error("API budget exhausted");
  const r2 = await ctx.run("gh", ["api", path2], { timeoutMs: 5e3 });
  if (r2.code !== 0 || r2.timedOut) throw new Error("API unavailable");
  return JSON.parse(r2.stdout);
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
async function overlapCount({ repo, pr }, comparison, ctx, budget) {
  const files2 = await api(ctx, `repos/${repo}/pulls/${pr.number}/files?per_page=100`, budget);
  if (files2.length >= 100) throw new Error("PR files truncated");
  const paths = new Set(files2.flatMap(fileNames));
  const main4 = await api(ctx, `repos/${repo}/compare/${comparison.merge_base_commit.sha}...${comparison.base_commit.sha}`, budget);
  if (!Array.isArray(main4.files)) throw new Error("missing main files");
  if (main4.files.length >= 300) throw new Error("main files truncated");
  return main4.files.filter((f) => fileNames(f).some((path2) => paths.has(path2))).length;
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
  const lines2 = [];
  for (const ref of refs) lines2.push(`${ref} \u2014 ${await staleness(details.get(ref), ctx, budget)}`);
  return lines2.join("\n");
}
var completedCheck, sha, fileNames;
var init_stale_check = __esm({
  "src/lanes/stale-check.ts"() {
    completedCheck = (check3) => check3.status === "completed" && ["success", "skipped", "neutral"].includes(check3.conclusion);
    sha = (value) => typeof value === "string" && /^[a-f0-9]{40,64}$/.test(value);
    fileNames = (file) => file.previous_filename ? [file.filename, file.previous_filename] : [file.filename];
  }
});

// src/lanes/commands/green-prs.ts
import { existsSync as existsSync18, mkdirSync as mkdirSync13, readFileSync as readFileSync23, writeFileSync as writeFileSync10 } from "node:fs";
import { join as join42 } from "node:path";
function green(pr, excluded) {
  return !pr.isDraft && !pr.labels.some((l2) => excluded.includes(l2.name)) && pr.statusCheckRollup.length > 0 && pr.statusCheckRollup.every((s) => ["SUCCESS", "SKIPPED", "NEUTRAL"].includes(s.conclusion ?? s.state ?? ""));
}
function addRefs(refs, details, { repo, prs, excluded }) {
  for (const pr of prs.filter((p) => green(p, excluded))) {
    const ref = `${repo}#${pr.number}`;
    refs.push(ref);
    details.set(ref, { repo, pr });
  }
}
async function greenPrs(opts, c2, root, ctx) {
  if (opts.new && opts.ack) throw new UsageError("--new and --ack are mutually exclusive");
  const repos2 = c2.github?.repos.length ? c2.github.repos : [.../* @__PURE__ */ new Set([...c2.lanes.map((l2) => l2.repo).filter((repo) => typeof repo === "string"), ...Object.keys(c2.repos)])];
  if (!repos2.length) {
    ctx.err("no repositories configured (lanes.json github.repos)");
    return 1;
  }
  if (!ctx.which("gh")) {
    ctx.err("gh not found");
    return 2;
  }
  const refs = [];
  const details = /* @__PURE__ */ new Map();
  for (const repo of repos2) {
    const r2 = await ctx.run("gh", ["pr", "list", "--repo", repo, "--author", c2.github?.author || "@me", "--state", "open", "--limit", "100", "--json", "number,headRefOid,isDraft,labels,statusCheckRollup"], { timeoutMs: 3e4 });
    if (r2.code !== 0 || r2.timedOut) {
      ctx.err(`gh pr list failed for ${repo}: ${r2.stderr.trim()}`);
      return 2;
    }
    try {
      const prs = JSON.parse(r2.stdout);
      addRefs(refs, details, { repo, prs, excluded: c2.github?.excludeLabels || [] });
    } catch {
      ctx.err(`invalid gh pr list response for ${repo}`);
      return 2;
    }
  }
  refs.sort();
  const ack = join42(root, ".state/green-ack");
  if (opts.ack) {
    mkdirSync13(join42(root, ".state"), { recursive: true });
    writeFileSync10(ack, refs.length ? `${refs.join("\n")}
` : "");
    ctx.out(`acked ${refs.length}`);
    return 0;
  }
  const previous = opts.new && existsSync18(ack) ? readFileSync23(ack, "utf8").split(/\r?\n/) : [];
  const output = opts.new ? refs.filter((r2) => !previous.includes(r2)) : refs;
  if (output.length) ctx.out(await annotatedRefs(output, details, ctx));
  return opts.new && !output.length ? 1 : 0;
}
var init_green_prs = __esm({
  "src/lanes/commands/green-prs.ts"() {
    init_config();
    init_stale_check();
  }
});

// src/lanes/commands/close-remove.ts
import { cpSync, existsSync as existsSync19, mkdirSync as mkdirSync14, realpathSync as realpathSync2 } from "node:fs";
import { basename as basename6, dirname as dirname8, join as join43 } from "node:path";
async function git(ctx, dir, args) {
  try {
    const r2 = await ctx.run("git", ["-C", dir, ...args], { timeoutMs: GIT_MS });
    return r2.timedOut ? void 0 : { code: r2.code, out: r2.stdout };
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
function foreign(porcelain) {
  return porcelain.split("\n").filter((l2) => l2.trim()).filter((l2) => {
    return !inAiWork(l2.slice(3).replace(/^"|"$/g, ""));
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
  const src = join43(cwd, AI_WORK);
  if (!existsSync19(src)) return { ok: true };
  const base = join43(clone, AI_WORK, "keep", "removed-worktrees", basename6(cwd));
  const dest = existsSync19(base) ? `${base}-${ctx.now().getTime()}` : base;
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
  if (!existsSync19(wt.cwd)) return left("worktree already removed");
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
  if (removed?.code === 0) return `worktree removed: ${cwd} (${AI_WORK} archived under ${join43(clone, AI_WORK, "keep", "removed-worktrees")}; branch kept)`;
  await git(ctx, clone, ["worktree", "lock", "--reason", `lanes ${id}`, cwd]);
  return "worktree left: git refused to remove it (re-locked)";
}
var GIT_MS, AI_WORK, left, real, inAiWork;
var init_close_remove = __esm({
  "src/lanes/commands/close-remove.ts"() {
    init_processes();
    GIT_MS = 1e4;
    AI_WORK = ".ai-work";
    left = (why) => ({ ok: false, why });
    real = (p) => {
      try {
        return realpathSync2(p);
      } catch {
        return void 0;
      }
    };
    inAiWork = (path2) => path2 === AI_WORK || path2.startsWith(`${AI_WORK}/`);
  }
});

// src/lanes/commands/close.ts
import { existsSync as existsSync20 } from "node:fs";
import { basename as basename7, dirname as dirname9 } from "node:path";
function closeBody(id, to, reason, unread2) {
  const body = [
    `Lane ${id} is closed.${to ? ` Reassigned to ${to}.` : ""}${reason ? ` Reason: ${clean(reason)}` : ""}`,
    "",
    `${to ? `${to}: pick up` : "Pick up"} the work and any unread messages of ${id}. No message file was moved or edited.`,
    ""
  ];
  if (unread2 === void 0) body.push(`Unread inbox of ${id}: none known (${id}-inbox.marker does not exist).`);
  else if (unread2.length) body.push(`Unread inbox files of ${id} (newer than ${id}-inbox.marker):`, ...unread2.map((m2) => `- ${m2.name}`));
  else body.push(`Unread inbox files of ${id}: none.`);
  return `${body.join("\n")}
`;
}
async function quitRefusal(session, ctx) {
  const busy = (await descendants2(ctx, session.pid)).filter(isBusyChild);
  if (busy.length) return `busy children: ${busy.join(" ")}`;
  const age2 = idleMinutes(session.cwd, ctx);
  return age2 !== void 0 && age2 < 3 ? "session wrote less than 180s ago" : void 0;
}
async function awaitExit2(pid, ctx) {
  for (let i2 = 0; i2 < 10; i2++) {
    await (ctx.sleep ? ctx.sleep(1e3) : new Promise((done) => setTimeout(done, 1e3)));
    if (!await alive(ctx, pid)) return true;
  }
  return false;
}
async function quit(session, c2, root, ctx) {
  const refusal = await quitRefusal(session, ctx);
  if (refusal) {
    ctx.err(`REFUSED: ${refusal}`);
    return false;
  }
  if (await nudge(session.id, "/quit", {}, c2, root, ctx) !== 0) return false;
  if (await awaitExit2(session.pid, ctx)) return true;
  ctx.err(`REFUSED: pi ${session.pid} did not quit`);
  return false;
}
async function removalHint(cwd, ctx) {
  if (!existsSync20(cwd)) return { text: "worktree already removed; no removal hint" };
  const common = await ctx.run("git", ["-C", cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeoutMs: 1e4 });
  if (!gitAnswered(common)) throw new Error("cannot find clone for worktree removal hint");
  const dir = dirname9(common.stdout.trim());
  const clone = shellQuote(dir);
  const wt = shellQuote(cwd);
  return { text: `when merged, remove the worktree: git -C ${clone} worktree unlock ${wt} && git -C ${clone} worktree remove ${wt}`, clone: dir };
}
function persistClosed(c2, root, record3) {
  c2.lanes.find((l2) => l2.id === record3.id).closed = { reason: record3.reason, by: record3.by, at: record3.at.toISOString() };
  try {
    saveConfig(root, c2);
  } catch (error) {
    throw new Error(`cannot write closed state to lanes.json: ${error.message}`);
  }
}
function parseClose(id, opts, c2, ctx) {
  if (!c2.lanes.some((l2) => l2.id === id)) throw new UsageError(`not a lane: ${id}`);
  const to = opts["reassign-to"];
  const from = opts.from || ctx.env.PI_ORCH_ID || c2.coordinator.id;
  if (to && !isValidOther(to, id)) throw new UsageError("--reassign-to must be a valid id different from the closed lane");
  if (!validId(from)) throw new UsageError("invalid sender id");
  if (to && !isKnownParty(to, c2)) ctx.err(`unknown reassignment target: ${to}`);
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
  if (!existsSync20(cwd)) return false;
  const status2 = keep2 ? "worktree left: --keep-worktree" : await tryRemove(id, cwd, clone, ctx);
  ctx.out(status2);
  return status2.startsWith("worktree removed");
}
async function stopSession(id, session, quitRequested, c2, root, ctx) {
  if (!session) return true;
  if (!quitRequested) {
    ctx.err(`${id} is still running; type /quit in its session or use --quit`);
    return true;
  }
  return quit(session, c2, root, ctx);
}
async function close(id, opts, c2, root, ctx) {
  const { to, from } = parseClose(id, opts, c2, ctx);
  const target = laneTarget(id, c2, root, ctx);
  const hint = await removalHint(target.cwd, ctx);
  const backend = backendFor(c2, ctx, root);
  const unread2 = await backend.unread(id, { groups: target.lane?.group ? [target.lane.group] : [] });
  const pid = existsSync20(target.cwd) ? await piIn(target.cwd, ctx) : void 0;
  if (!await stopSession(id, pid ? { id, pid, cwd: target.cwd } : void 0, Boolean(opts.quit), c2, root, ctx)) return 1;
  const at = ctx.now();
  persistClosed(c2, root, { id, reason: opts.reason || "", by: from, at });
  await announce({ id, to, from, reason: opts.reason }, unread2, backend, ctx, at);
  if (await removeWorktree(id, target.cwd, hint.clone, Boolean(opts["keep-worktree"]), ctx)) return 0;
  ctx.out(hint.text);
  return 0;
}
var BUSY_CHILD, isBusyChild, gitAnswered, isValidOther, isKnownParty;
var init_close = __esm({
  "src/lanes/commands/close.ts"() {
    init_backend();
    init_config();
    init_names();
    init_processes();
    init_sessions();
    init_status_line();
    init_terminal();
    init_close_remove();
    init_nudge();
    BUSY_CHILD = /^(dotnet|vstest.*|testhost.*|npm|yarn|pnpm|pi-phase|git|docker|make)$/i;
    isBusyChild = (cmd) => /\bpi-phase run\b/.test(cmd) || BUSY_CHILD.test(basename7(cmd.split(/\s+/)[0]));
    gitAnswered = (r2) => r2.code === 0 && !r2.timedOut && r2.stdout.trim() !== "";
    isValidOther = (candidate, id) => validId(candidate) && candidate !== id;
    isKnownParty = (candidate, c2) => candidate === c2.coordinator.id || c2.lanes.some((l2) => l2.id === candidate);
  }
});

// src/lanes/commands/status.ts
import { existsSync as existsSync21 } from "node:fs";
async function status(c2, root, ctx, all = false) {
  const backend = backendFor(c2, ctx, root);
  const processes = await runningPi(ctx);
  const rows = [["LANE", "ROLE", "PARENT", "REPO", "BRANCH", "RUN", "IDLE", "STATUS", "LAST MESSAGE"]];
  for (const lane of statusLanes({ c: c2, root, ctx }, all)) {
    const pid = findPid(lane.cwd, processes, ctx);
    const messages2 = [
      ...await backend.inbox(lane.id, { groups: lane.group ? [lane.group] : [] }),
      ...await backend.list({ from: lane.id, limit: 1 })
    ].sort((a2, b) => b.at.getTime() - a2.at.getTime());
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
  warnMissingOrchestrators(c2, ctx);
  const widths = rows[0].map((_, i2) => Math.max(...rows.map((r2) => r2[i2].length)));
  ctx.out(rows.map((r2) => r2.map((s, i2) => i2 === r2.length - 1 ? s : s.padEnd(widths[i2])).join("  ")).join("\n"));
  if (all) showClosed(c2, ctx);
  return 0;
}
function statusLanes(env, all) {
  const { c: c2, root, ctx } = env;
  return [
    {
      id: c2.coordinator.id,
      repo: "-",
      branch: "-",
      group: null,
      role: "coord",
      parent: "-",
      label: c2.coordinator.id,
      cwd: expand(c2.coordinator.cwd, c2, root, ctx.home)
    },
    ...laneTree(c2, all).filter(({ lane }) => !lane.closed).map(({ lane, depth }) => ({
      ...lane,
      role: lane.role || "lane",
      parent: effectiveParent(lane, c2),
      label: "  ".repeat(depth) + lane.id,
      cwd: laneDir(lane, c2, root, ctx)
    }))
  ];
}
function showClosed(c2, ctx) {
  const lanes = c2.lanes.filter((lane) => lane.closed);
  if (!lanes.length) return;
  ctx.out("closed\nLANE	REASON	BY	TIME");
  for (const lane of lanes) {
    const { reason, by, at } = lane.closed;
    ctx.out(`${lane.id}	${reason}	${by}	${at}`);
  }
}
function findPid(cwd, processes, ctx) {
  let pid = "missing";
  if (existsSync21(cwd)) {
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
function warnMissingOrchestrators(c2, ctx) {
  const active = c2.lanes.filter((l2) => !l2.retired && !l2.closed);
  for (const repo of new Set(active.filter((l2) => l2.repo).map((l2) => l2.repo))) {
    const lanes = active.filter((l2) => l2.repo === repo);
    if (lanes.length > 1 && !repoOrchestrator(c2, repo)) {
      ctx.err(`warning: ${repo}: ${lanes.length} lanes, no repo-orch`);
    }
  }
}
var init_status = __esm({
  "src/lanes/commands/status.ts"() {
    init_backend();
    init_config();
    init_sessions();
    init_processes();
  }
});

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
async function who(args, opts, c2, root, ctx) {
  if (args.length) throw new UsageError("who takes no positional arguments");
  const selection = { repo: opts.repo, issue: opts.issue === void 0 ? void 0 : parseIssue(opts.issue) };
  const now = ctx.now();
  const input = await readRoster(c2, root, ctx);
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
var init_who = __esm({
  "src/lanes/commands/who.ts"() {
    init_config();
    init_issue_register();
    init_roster();
  }
});

// src/lanes/commands/unacked.ts
import { statSync as statSync15 } from "node:fs";
import { join as join44 } from "node:path";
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
      const result3 = [id, ...rest];
      memo.set(start2, result3);
      return result3;
    }
    memo.set(start2, null);
    return null;
  }
  return split(0) ?? [token];
}
function directedMessages(messages2, lanes) {
  const reserved = /* @__PURE__ */ new Set(["", "ALL", "BCAST", lanes.broadcast, ...lanes.groups]);
  const known = /* @__PURE__ */ new Set([...lanes.rows.filter((r2) => r2.identity !== "message-only").map((r2) => r2.lane), ...messages2.map((m2) => m2.from), ...reserved]);
  const cache = /* @__PURE__ */ new Map();
  const recipients = (token) => {
    if (!cache.has(token)) cache.set(token, endpoints(token, known).filter((id) => !reserved.has(id)));
    return cache.get(token);
  };
  return messages2.filter((m2) => !reserved.has(m2.from)).map((message) => ({
    message,
    recipients: [...new Set(message.to.flatMap(recipients))].filter((id) => id !== message.from)
  }));
}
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
  const { directed, now, minutes: minutes2, hours } = input;
  const lastSent = lastReplies(directed);
  const rows = [];
  const roster = new Map(input.lanes.rows.map((row) => [row.lane, row]));
  for (const { message, recipients } of directed) {
    const at = message.at.getTime();
    const age2 = now.getTime() - at;
    if (age2 < minutes2 * 6e4 || age2 > hours * 36e5) continue;
    for (const to of recipients) {
      if ((lastSent.get(pair(to, message.from)) ?? -Infinity) <= at) rows.push(pendingRow(message, to, age2, { marker: input.markers.get(to), recipient: roster.get(to) }));
    }
  }
  const timestamps = new Map(directed.map(({ message }) => [message.name, message.at.getTime()]));
  return rows.sort((a2, b) => timestamps.get(a2.name) - timestamps.get(b.name) || a2.name.localeCompare(b.name) || a2.to.localeCompare(b.to));
}
function readMarkers(dir, directed) {
  const markers = /* @__PURE__ */ new Map();
  for (const id of new Set(directed.flatMap((m2) => m2.recipients))) {
    try {
      const stat2 = statSync15(join44(dir, `${id}-inbox.marker`));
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
  return [...summaries.values()].sort((a2, b) => b.oldest - a2.oldest || a2.recipient.localeCompare(b.recipient));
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
async function unacked(args, opts, c2, root, ctx) {
  if (args.length) throw new UsageError("unacked takes no positional arguments");
  const minutes2 = opts.minutes === void 0 ? c2.messages.ackMinutes ?? ACK_MINUTES_DEFAULT : Number(opts.minutes);
  const hours = opts.hours === void 0 ? c2.messages.ackLookbackHours ?? ACK_LOOKBACK_HOURS_DEFAULT : Number(opts.hours);
  const now = ctx.now();
  const input = await readRoster(c2, root, ctx);
  if (input.sources.messages.status !== "ok") {
    ctx.err(`messages ${input.sources.messages.status}: ${input.sources.messages.detail ?? "unavailable"}`);
    return 2;
  }
  const roster = buildRoster(input, now);
  const lanes = { rows: roster.rows, groups: c2.lanes.flatMap((l2) => l2.group ? [l2.group] : []), broadcast: c2.messages.broadcast };
  const directed = directedMessages(input.messages, lanes);
  const markers = readMarkers(expand(c2.messages.dir, c2, root, ctx.home), directed);
  const { rows, excluded } = selectRecipients(classifyDirected({ directed, markers, lanes, now, minutes: minutes2, hours }), Boolean(opts["include-retired"]));
  if (opts.json) ctx.out(JSON.stringify({ at: now.toISOString(), minutes: minutes2, hours, rows, excluded, sources: roster.sources }, null, 2));
  else {
    humanReport(rows, markers, ctx);
    humanSources(roster.sources, ctx);
  }
  return rows.length ? 0 : 1;
}
var ACK_MINUTES_DEFAULT, ACK_LOOKBACK_HOURS_DEFAULT, HUMAN_MESSAGE_LIMIT, pair;
var init_unacked = __esm({
  "src/lanes/commands/unacked.ts"() {
    init_config();
    init_roster();
    init_who();
    ACK_MINUTES_DEFAULT = 30;
    ACK_LOOKBACK_HOURS_DEFAULT = 24;
    HUMAN_MESSAGE_LIMIT = 20;
    pair = (from, to) => `${from}\0${to}`;
  }
});

// src/lanes/commands/register.ts
import { statSync as statSync16 } from "node:fs";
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
  const canonical3 = ctx.realpath(resolve11(ctx.cwd, cwd ?? ctx.cwd));
  if (!statSync16(canonical3).isDirectory()) throw new Error(`not a directory: ${canonical3}`);
  return canonical3;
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
var init_register = __esm({
  "src/lanes/commands/register.ts"() {
    init_config();
    init_names();
    init_processes();
    init_registration();
  }
});

// src/lanes/main.ts
function parseOption(argv, i2, opts) {
  const token = argv[i2];
  const { equals, key } = optionName({ argv, index: i2 });
  if (FLAGS.includes(key)) {
    if (equals >= 0) throw new UsageError(`unknown option ${token}`);
    opts[key] = "true";
    return i2;
  }
  if (equals < 0) requireValue({ argv, index: i2 });
  if (["exclude-tty", "role", "orchestrates"].includes(key)) return parseRepeated(argv, i2, opts, equals);
  return parseSingleOption({ argv, index: i2 }, opts, { key, equals });
}
function parseSingleOption({ argv, index: i2 }, opts, { key, equals }) {
  const token = argv[i2];
  if (Object.hasOwn(opts, key)) throw new UsageError(`duplicate option ${token}`);
  opts[key] = equals < 0 ? argv[++i2] : token.slice(equals + 1);
  return i2;
}
function parseRepeated(argv, i2, opts, equals) {
  const { key } = optionName({ argv, index: i2 });
  const values = [equals < 0 ? argv[++i2] : argv[i2].slice(equals + 1)];
  if (key === "exclude-tty") i2 = consumeTtys({ argv, index: i2, values });
  opts[key] = [opts[key], ...values].filter(Boolean).join(key === "orchestrates" ? ";" : ",");
  return i2;
}
function consumeTtys({ argv, index: i2, values }) {
  while (argv[i2 + 1] && /^ttys\d+$/.test(argv[i2 + 1])) values.push(argv[++i2]);
  return i2;
}
function requireValue({ argv, index }) {
  const value = argv[index + 1];
  if (value === void 0 || value.startsWith("--")) throw new UsageError(`missing value for ${argv[index]}`);
}
function parse(argv) {
  const positional = [];
  const opts = {};
  for (let i2 = 0; i2 < argv.length; i2++) {
    const token = argv[i2];
    if (token === "--") {
      positional.push(...argv.slice(i2 + 1));
      break;
    }
    if (token.startsWith("--") || token === "-m") i2 = parseOption(argv, i2, opts);
    else appendPositional({ argv, index: i2 }, positional);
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
  const { c: c2, root, ctx } = env;
  const handlers = {
    add: () => add(args[0], opts, c2, root, ctx),
    start: () => startCommand(args[0], opts, env),
    run: () => runCommand(args[0], opts, env),
    resume: () => resume(args, opts, env),
    messages: () => messagesPrune(opts, c2, root, ctx),
    send: () => send(args, opts, c2, root, ctx),
    who: () => who(args, opts, c2, root, ctx),
    unacked: () => unacked(args, opts, c2, root, ctx),
    register: () => register(args[0], opts, root, ctx),
    unregister: () => unregister(args[0], root, ctx),
    "idle-check": () => idleCheck(opts, c2, root, ctx),
    nudge: () => nudge(args[0], args[1], opts, c2, root, ctx),
    "resume-check": () => resumeCheck(c2, root, ctx),
    "green-prs": () => greenPrs(opts, c2, root, ctx),
    handoff: () => handoff(args, opts, env),
    snooze: () => snooze2(args, opts, env),
    reap: () => reap(args, opts, env),
    close: () => closeCommand(input, env),
    status: () => status(c2, root, ctx, Boolean(opts.all))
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
    const c2 = loadConfig(root);
    const code = await dispatch(input, { c: c2, root, ctx });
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
function invalidMinutes(minutes2) {
  if (!/^\d+$/.test(minutes2)) return true;
  return !Number.isSafeInteger(Number(minutes2)) || Number(minutes2) <= 0;
}
function validateBounds(args, bounds) {
  if (args.length < bounds[0] || args.length > bounds[1]) throw new UsageError(HELP);
}
function appendPositional({ argv, index }, positional) {
  const token = argv[index];
  if (token.startsWith("-") && token !== "-") throw new UsageError(`unknown option ${token}`);
  positional.push(token);
}
var HELP, OPTIONS, FLAGS;
var init_main = __esm({
  "src/lanes/main.ts"() {
    init_handoff2();
    init_reap();
    init_snooze();
    init_config();
    init_init();
    init_adopt();
    init_add();
    init_resume();
    init_send();
    init_idle_check();
    init_nudge();
    init_resume_check();
    init_green_prs();
    init_close();
    init_retention();
    init_status();
    init_who();
    init_unacked();
    init_register();
    init_context_format();
    HELP = `Usage: lanes [--dir root] <command> [options]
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
    OPTIONS = {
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
    FLAGS = [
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
  }
});

// src/lanes-flow.ts
import { existsSync as existsSync22, realpathSync as realpathSync3 } from "node:fs";
import { join as join45 } from "node:path";
import { pathToFileURL } from "node:url";
function lanesCtxFrom(ctx) {
  return {
    home: ctx.home,
    cwd: ctx.cwd,
    env: ctx.env,
    platform: ctx.platform,
    now: ctx.now,
    run: ctx.run,
    which: ctx.which,
    out: ctx.out,
    err: ctx.err,
    stdinTTY: ctx.stdinTTY,
    readStdin: async () => "",
    templatesDir: join45(ctx.home, ".local/share/pi-setup/lanes/templates"),
    piAgentDir: ctx.env.PI_CODING_AGENT_DIR || join45(ctx.home, ".pi/agent"),
    loadModule: (path2) => import(pathToFileURL(path2).href),
    realpath: realpathSync3
  };
}
async function recentFirst(ctx, checkouts) {
  const scored = [];
  for (let i2 = 0; i2 < checkouts.length; i2 += 8) {
    scored.push(...await Promise.all(checkouts.slice(i2, i2 + 8).map(async (checkout) => {
      const r2 = await ctx.run("git", ["-C", checkout.path, "log", "-1", "--format=%ct"], { timeoutMs: 5e3 });
      return { checkout, time: r2.code === 0 ? Number(r2.stdout.trim()) || 0 : 0 };
    })));
  }
  return scored.sort((a2, b) => b.time - a2.time).map((s) => s.checkout);
}
async function issuesFor(ctx, repo, user) {
  if (!ctx.which("gh")) return void 0;
  const r2 = await ctx.run("gh", ["issue", "list", "--repo", repo, "--state", "open", "--limit", "30", "--json", "number,title,assignees"], { timeoutMs: 15e3 });
  if (r2.code !== 0 || r2.timedOut) return void 0;
  try {
    const issues = JSON.parse(r2.stdout);
    return issues.length ? issues.map((i2) => ({ number: i2.number, title: i2.title, mine: i2.assignees.some((a2) => a2.login === user) })) : void 0;
  } catch {
    return void 0;
  }
}
async function runLanesFlow(ctx, options, p, nested = false) {
  if (!p) {
    ctx.out("pi-setup lanes is interactive; in scripts use lanes init <dir>, lanes --dir <dir> add <ID> --repo owner/name and lanes --dir <dir> start coordinator");
    return 1;
  }
  if (!existsSync22(join45(ctx.home, ".local/share/pi-setup/lanes/lanes.mjs"))) throw new SetupError("lanes is not installed; run ./install.sh --with lanes");
  if (!nested) p.intro("pi-setup lanes");
  const settings3 = readSettings(join45(ctx.home, ".pi/agent/user.json"));
  const reposRoot = typeof settings3.reposRoot === "string" ? settings3.reposRoot : join45(ctx.home, "repos");
  const requestedDir = options.dir ? expandHome(options.dir, ctx.home) : "";
  const dir = requestedDir || join45(reposRoot, ".lanes");
  const c2 = existsSync22(join45(dir, "lanes.json")) ? loadConfig(dir) : void 0;
  const choice = await collectLanes(p, {
    dir: requestedDir || void 0,
    reposRoot,
    home: ctx.home,
    existingIds: c2 ? [c2.coordinator.id, ...c2.lanes.map((l2) => l2.id)] : ["L0"],
    existingIdsFor: (selected) => {
      if (!existsSync22(join45(selected, "lanes.json"))) return ["L0"];
      const existing = loadConfig(selected);
      return ["L0", existing.coordinator.id, ...existing.lanes.map((l2) => l2.id)];
    },
    checkouts: await recentFirst(ctx, listCheckouts(reposRoot)),
    issues: (repo) => issuesFor(ctx, repo, settings3.githubUser)
  });
  if (choice === CANCEL) {
    if (!nested) p.outro("Cancelled.");
    return 1;
  }
  const laneCtx = lanesCtxFrom(ctx);
  const created = [];
  if (!existsSync22(join45(choice.dir, "lanes.json")) && await main(["init", choice.dir, "--repos-root", reposRoot], laneCtx) !== 0) return 1;
  for (const lane of choice.lanes) {
    const argv = ["--dir", choice.dir, "add", lane.id, "--repo", lane.repo, "--path", lane.path, ...lane.issue ? ["--issue", String(lane.issue)] : [`--goal=${lane.goal}`]];
    if (await main(argv, laneCtx) !== 0) {
      ctx.err(`Could not create ${lane.id}; created lanes: ${created.join(", ") || "none"}`);
      return 1;
    }
    created.push(lane.id);
  }
  const open = await p.confirm({ message: "Open the coordinator now?", initial: true });
  if (p.isCancel(open)) return 1;
  if (open === true && await main(["--dir", choice.dir, "start", "coordinator"], laneCtx) !== 0) return 1;
  p.note(`The coordinator starts lanes with: lanes --dir ${shellQuote(choice.dir)} start ${created[0]}`);
  if (!nested) p.outro("Lanes ready.");
  return 0;
}
var init_lanes_flow = __esm({
  "src/lanes-flow.ts"() {
    init_lanes_wizard();
    init_repos_scan();
    init_settings();
    init_types();
    init_config();
    init_main();
    init_terminal();
  }
});

// src/install-log.ts
import { appendFileSync as appendFileSync2, mkdirSync as mkdirSync15 } from "node:fs";
import { dirname as dirname10, join as join46 } from "node:path";
function appendLog(ctx, text4) {
  try {
    mkdirSync15(dirname10(logPath(ctx)), { recursive: true });
    appendFileSync2(logPath(ctx), text4);
  } catch {
  }
}
var logPath;
var init_install_log = __esm({
  "src/install-log.ts"() {
    logPath = (ctx) => join46(ctx.home, ".local/state/pi-setup/install.log");
  }
});

// src/fsx.ts
import {
  chmodSync,
  closeSync as closeSync4,
  copyFileSync as copyFileSync3,
  existsSync as existsSync23,
  fsyncSync,
  mkdirSync as mkdirSync16,
  openSync as openSync4,
  readdirSync as readdirSync17,
  realpathSync as realpathSync4,
  renameSync as renameSync7,
  statSync as statSync17,
  utimesSync as utimesSync2,
  writeSync
} from "node:fs";
import { dirname as dirname11, join as join47 } from "node:path";
function timestamp(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}
function listFiles(dir, base = "") {
  if (!existsSync23(dir)) return [];
  const out = [];
  for (const entry2 of readdirSync17(join47(dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${entry2.name}` : entry2.name;
    if (entry2.isFile()) {
      if (!isClutterFile(entry2.name)) out.push(rel);
    } else if (entry2.isDirectory() && !isClutterDir(entry2.name)) out.push(...listFiles(dir, rel));
  }
  return out.sort();
}
function backupCopy(from, to) {
  copyFileSync3(from, to);
  const st = statSync17(from);
  chmodSync(to, st.mode & 4095);
  utimesSync2(to, st.atime, st.mtime);
}
function atomicWrite(link, data, mode, pid = process.pid) {
  const path2 = existsSync23(link) ? realpathSync4(link) : link;
  mkdirSync16(dirname11(path2), { recursive: true });
  const tmp = `${path2}.tmp-${pid}`;
  const fd = openSync4(tmp, "w", mode);
  try {
    writeSync(fd, data);
    fsyncSync(fd);
  } finally {
    closeSync4(fd);
  }
  chmodSync(tmp, mode);
  renameSync7(tmp, path2);
}
var pad, isClutterFile, isClutterDir;
var init_fsx = __esm({
  "src/fsx.ts"() {
    pad = (n3) => String(n3).padStart(2, "0");
    isClutterFile = (name) => name.endsWith(".pi-setup-new") || name.endsWith(".pyc") || name === ".DS_Store" || name.startsWith("._");
    isClutterDir = (name) => name === "__pycache__" || name === "node_modules" || name === ".ai-work";
  }
});

// src/manifest.ts
import { createHash as createHash6 } from "node:crypto";
import { existsSync as existsSync24, lstatSync as lstatSync7, readFileSync as readFileSync24 } from "node:fs";
import { isAbsolute as isAbsolute6, join as join48, relative as relative8 } from "node:path";
function sha256(buf) {
  return createHash6("sha256").update(buf).digest("hex");
}
function fileSha(path2) {
  try {
    return lstatSync7(path2).isFile() ? sha256(readFileSync24(path2)) : void 0;
  } catch {
    return void 0;
  }
}
function emptyManifest(now) {
  const stamp = now.toISOString();
  return { version: 1, installedAt: stamp, updatedAt: stamp, source: noSource(), files: {}, symlinks: {}, dirs: [], json: {} };
}
function problemWith(rel, allowProtected = false) {
  if (typeof rel !== "string" || rel === "") return "empty path";
  if (rel.includes("\0") || rel.includes("\\")) return "invalid character";
  if (isAbsolute6(rel)) return "absolute path";
  if (rel.split("/").some((s) => s === "" || s === "." || s === "..")) return "path escapes its directory";
  const prefix = ".pi/agent/";
  if (!allowProtected && rel.startsWith(prefix)) {
    const sub = rel.slice(prefix.length);
    if (DENY_FILES.includes(sub) || DENY_DIRS.some((d) => sub === d || sub.startsWith(`${d}/`))) return "protected path";
  }
  return void 0;
}
function fromHomeRel(home, rel) {
  const problem = problemWith(rel);
  if (problem) throw new SetupError(`manifest path rejected (${problem}): ${String(rel)}`);
  return join48(home, rel);
}
function symlinkTarget(home, rel) {
  const problem = problemWith(rel, true);
  if (problem) throw new SetupError(`manifest target rejected (${problem}): ${String(rel)}`);
  return join48(home, rel);
}
function homeRel(home, abs) {
  const rel = relative8(home, abs);
  if (rel === "" || rel.startsWith("..") || isAbsolute6(rel)) throw new SetupError(`${abs} is outside ${home}`);
  return rel.split("\\").join("/");
}
function checkBackupRel(rel) {
  if (typeof rel !== "string" || rel === "" || isAbsolute6(rel) || rel.split("/").some((s) => s === "" || s === "." || s === "..")) {
    throw new SetupError(`manifest backup path rejected: ${String(rel)}`);
  }
  return rel;
}
function validateManifest(home, m2) {
  for (const [rel, e] of Object.entries(m2.files)) {
    fromHomeRel(home, rel);
    if (e.pending) fromHomeRel(home, e.pending.path);
    if (e.backup !== void 0) checkBackupRel(e.backup);
  }
  for (const [rel, l2] of Object.entries(m2.symlinks)) {
    fromHomeRel(home, rel);
    symlinkTarget(home, l2.target);
  }
  for (const rel of m2.dirs) fromHomeRel(home, rel);
  for (const rel of Object.keys(m2.pendingNew ?? {})) fromHomeRel(home, rel);
  for (const [rel, j] of Object.entries(m2.json)) {
    fromHomeRel(home, rel);
    if (j.backup !== void 0) checkBackupRel(j.backup);
  }
  for (const c2 of Object.values(m2.components ?? {})) {
    if (!c2.service) continue;
    if (typeof c2.service.label !== "string" || !/^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(c2.service.label)) {
      throw new SetupError(`manifest service label rejected: ${String(c2.service.label)}`);
    }
    for (const rel of c2.service.files) fromHomeRel(home, rel);
  }
}
function readManifest(piDir) {
  const path2 = manifestPath(piDir);
  if (!existsSync24(path2)) return void 0;
  const bad = (why) => new SetupError(`${path2}: ${why}; move it aside to re-adopt your files with ./install.sh`);
  let data;
  try {
    data = JSON.parse(readFileSync24(path2, "utf8"));
  } catch (error) {
    throw bad(error.message);
  }
  const m2 = data;
  const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
  if (!isObject(m2) || m2.version !== 1 || !isObject(m2.files) || !isObject(m2.symlinks) || !isObject(m2.json) || !Array.isArray(m2.dirs)) {
    throw bad("not a version 1 manifest");
  }
  return m2;
}
function saveIfChanged(piDir, old, next, now) {
  const strip = (m2) => JSON.stringify({ ...m2, updatedAt: "" });
  if (old && strip(old) === strip(next)) return false;
  next.updatedAt = now.toISOString();
  atomicWrite(manifestPath(piDir), `${JSON.stringify(next, null, 2)}
`, 420);
  return true;
}
function pinnedBackups(m2) {
  const pinned = /* @__PURE__ */ new Set();
  for (const e of Object.values(m2?.files ?? {})) if (e.backup) pinned.add(e.backup);
  for (const e of Object.values(m2?.json ?? {})) if (e.backup) pinned.add(e.backup);
  return pinned;
}
function recordSet(entry2, op) {
  const i2 = entry2.ops.findIndex((o) => o.op === "set" && o.key === op.key);
  const prior = entry2.ops[i2];
  if (prior?.op === "set") entry2.ops[i2] = { ...op, before: prior.before };
  else entry2.ops.push(op);
}
function arrayIdentity(op) {
  if (op.op === "array-add") return { op: op.op, key: op.key, value: op.value };
  return op;
}
function recordArrayAdd(entry2, op) {
  const known = entry2.ops.some((o) => deepEqual(arrayIdentity(o), arrayIdentity(op)));
  if (!known) entry2.ops.push(op);
}
var noSource, dataDir, manifestPath, backupsDir, DENY_FILES, DENY_DIRS;
var init_manifest = __esm({
  "src/manifest.ts"() {
    init_fsx();
    init_settings();
    init_types();
    noSource = () => ({ release: null, commit: null });
    dataDir = (piDir) => join48(piDir, ".pi-setup");
    manifestPath = (piDir) => join48(dataDir(piDir), "manifest.json");
    backupsDir = (piDir) => join48(dataDir(piDir), "backups");
    DENY_FILES = ["auth.json", "auth.json.lock", "models-store.json", "guards.json", "lane-policy/policy.json"];
    DENY_DIRS = ["accounts", "sessions", "jobs", "relaunch", "context-budget", "pi-phase/state", "npm/node_modules", ".pi-setup"];
  }
});

// src/packages.ts
import { existsSync as existsSync25, readFileSync as readFileSync25 } from "node:fs";
import { join as join49, resolve as resolve12 } from "node:path";
function packageBinLinks(piDir, home) {
  return PACKAGE_BINS.map(([pkg, cmd]) => ({ path: join49(home, ".local/bin", cmd), target: join49(piDir, "npm/node_modules/@woksin", pkg, "bin", cmd) })).filter((link) => existsSync25(link.target));
}
function pinnedNpmManifest(before, selected) {
  let data;
  try {
    data = JSON.parse(before.toString("utf8"));
  } catch {
    return;
  }
  if (typeof data !== "object") return;
  if (data === null) return;
  if (Array.isArray(data)) return;
  const dependencies = { ...data.dependencies, ...Object.fromEntries(selected.map((p) => [p.name, p.version])) };
  if (!selected.length || deepEqual(data.dependencies, dependencies)) return before;
  return Buffer.from(`${JSON.stringify({ ...data, dependencies }, null, 2)}
`);
}
function readPackage(path2) {
  try {
    return JSON.parse(readFileSync25(join49(path2, "package.json"), "utf8"));
  } catch {
    return {};
  }
}
function selectedPins(piDir) {
  const settings3 = JSON.parse(readFileSync25(join49(piDir, "settings.json"), "utf8"));
  return PINNED_PACKAGES.filter((p) => settings3.packages?.includes(`npm:${npmSpec(p)}`));
}
function npmPackageCheck(spec, piDir) {
  const full = spec.slice(4);
  const at = full.indexOf("@", 1);
  const name = at < 0 ? full : full.slice(0, at);
  const expected = at < 0 ? "" : full.slice(at + 1);
  const version3 = packageVersion(piDir, name);
  const wrongVersion = /^\d+\.\d+\.\d+$/.test(expected) && version3 !== expected;
  if (version3 && !wrongVersion) return void 0;
  const id = `package:${name}`;
  const detail = version3 ? `${spec}: installed ${version3}, expected ${expected}` : `${spec} is missing`;
  return { id, title: id, status: PINNED_PACKAGES.some((p) => p.name === name) ? "fail" : "warn", detail, fix: `pi install ${spec}` };
}
function refersTo(value, name, piDir) {
  const source = packageSource(value);
  if (source === `npm:${name}` || source.startsWith(`npm:${name}@`)) return true;
  if (source.endsWith(`/local-packages/${name.split("/")[1]}`)) return true;
  if (!source || source.includes(":")) return false;
  const path2 = source.startsWith("~/") ? resolve12(piDir, "../..", source.slice(2)) : resolve12(piDir, source);
  return readPackage(path2).name === name;
}
function pinOperation(list, pkg, context) {
  const source = `npm:${npmSpec(pkg)}`;
  const matches = list.filter((p) => refersTo(p, pkg.name, context.piDir));
  const earlier = context.recorded.filter((value) => refersTo(value, pkg.name, context.piDir));
  const add2 = { op: "array-add", key: "packages", value: source, keyCreated: context.keyCreated };
  if (!matches.length) return context.fresh || !earlier.length ? add2 : void 0;
  if (matches.length !== 1) return;
  const before = matches[0];
  if (before === source) return context.fresh ? add2 : void 0;
  const managed = [`npm:${pkg.name}`, ...earlier].some((value) => deepEqual(value, before));
  if (!managed) return;
  return { op: "array-replace", key: "packages", before, after: source };
}
function recordedPackages(piDir) {
  return (readManifest(piDir)?.json[".pi/agent/settings.json"]?.ops ?? []).flatMap((op) => {
    if (op.key !== "packages") return [];
    return op.op === "array-add" ? [op.value] : op.op === "array-replace" ? [op.after] : [];
  });
}
function pinPackages(data, piDir, fresh3 = false) {
  const recorded = recordedPackages(piDir);
  const original = data.packages;
  const list = Array.isArray(original) ? [...original] : [];
  const ops = [];
  const context = { piDir, fresh: fresh3, recorded, keyCreated: original === void 0 };
  for (const pkg of PINNED_PACKAGES) {
    const op = pinOperation(list, pkg, context);
    if (!op) continue;
    if (op.op === "array-add" && !list.includes(op.value)) list.push(op.value);
    if (op.op === "array-replace") list[list.indexOf(op.before)] = op.after;
    ops.push(op);
  }
  if (ops.length) data.packages = list;
  return ops;
}
var PINNED_PACKAGES, PACKAGE_BINS, npmSpec, packageVersion, pinsMissing;
var init_packages = __esm({
  "src/packages.ts"() {
    init_manifest();
    init_settings();
    PINNED_PACKAGES = [
      { name: "@woksin/pi-jobs", version: "0.5.0" },
      { name: "@woksin/pi-context-budget", version: "0.5.0" },
      { name: "@woksin/pi-recover", version: "0.1.1" },
      { name: "@woksin/pi-orch", version: "0.3.1" }
    ];
    PACKAGE_BINS = [
      ["pi-context-budget", "pi-session"],
      ["pi-orch", "orch"],
      ["pi-orch", "orch-poll"]
    ];
    npmSpec = (pkg) => `${pkg.name}@${pkg.version}`;
    packageVersion = (piDir, name) => readPackage(join49(piDir, "npm/node_modules", name)).version;
    pinsMissing = (piDir, selected) => selected.some((p) => packageVersion(piDir, p.name) !== p.version);
  }
});

// src/backups.ts
import { existsSync as existsSync26, mkdirSync as mkdirSync17, readdirSync as readdirSync18, rmdirSync as rmdirSync2, rmSync as rmSync2, statSync as statSync18, unlinkSync as unlinkSync6 } from "node:fs";
import { dirname as dirname12, join as join50, relative as relative9 } from "node:path";
function filesBelow(dir, base = "") {
  const out = [];
  for (const e of readdirSync18(join50(dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...filesBelow(dir, rel));
    else out.push(rel);
  }
  return out;
}
function order(name) {
  const m2 = RUN_DIR.exec(name);
  return [m2[1], m2[2] ? Number(m2[2]) : 1];
}
function listBackups(piDir, pinned) {
  const base = backupsDir(piDir);
  if (!existsSync26(base)) return [];
  return readdirSync18(base, { withFileTypes: true }).filter((e) => e.isDirectory() && RUN_DIR.test(e.name)).map((e) => e.name).sort((a2, b) => {
    const [x, y2] = [order(a2), order(b)];
    return x[0] === y2[0] ? y2[1] - x[1] : x[0] < y2[0] ? 1 : -1;
  }).map((name) => {
    const files2 = filesBelow(join50(base, name));
    return { name, path: join50(base, name), files: files2, pinned: files2.some((f) => pinned.has(`${name}/${f}`)) };
  });
}
function pruneEmptyDirs(dir) {
  for (const e of readdirSync18(dir, { withFileTypes: true })) if (e.isDirectory()) pruneEmptyDirs(join50(dir, e.name));
  if (readdirSync18(dir).length === 0) rmdirSync2(dir);
}
function prune2(piDir, keep2, pinned, dryRun) {
  const removed = [];
  for (const info of listBackups(piDir, pinned).slice(keep2)) {
    if (!info.pinned) {
      removed.push(info.path);
      if (!dryRun) rmSync2(info.path, { recursive: true, force: true });
      continue;
    }
    for (const file of info.files) {
      if (pinned.has(`${info.name}/${file}`)) continue;
      removed.push(join50(info.path, file));
      if (!dryRun) unlinkSync6(join50(info.path, file));
    }
    if (!dryRun) {
      for (const e of readdirSync18(info.path, { withFileTypes: true })) if (e.isDirectory()) pruneEmptyDirs(join50(info.path, e.name));
    }
  }
  return removed;
}
function tidy(piDir) {
  const base = backupsDir(piDir);
  if (existsSync26(base) && statSync18(base).isDirectory()) pruneEmptyDirs(base);
  const data = dirname12(base);
  if (existsSync26(data) && readdirSync18(data).length === 0) rmdirSync2(data);
}
function backupsCommand(ctx, sub, keep2, dryRun) {
  const piDir = join50(ctx.home, ".pi", "agent");
  const pinned = pinnedBackups(readManifest(piDir));
  if (sub === "list") {
    const all = listBackups(piDir, pinned);
    if (all.length === 0) ctx.out("No backups.");
    for (const b of all) ctx.out(`${b.name}  ${b.files.length} file(s)${b.pinned ? "  (pinned: uninstall restores from it)" : ""}`);
    return 0;
  }
  const removed = prune2(piDir, keep2, pinned, dryRun);
  for (const path2 of removed) ctx.out(`${dryRun ? "would remove" : "remove"} ${path2}`);
  ctx.out(removed.length === 0 ? "Nothing to prune." : dryRun ? "Nothing was removed." : `Removed ${removed.length} item(s).`);
  return 0;
}
var RUN_DIR, BackupRun;
var init_backups = __esm({
  "src/backups.ts"() {
    init_fsx();
    init_manifest();
    RUN_DIR = /^(\d{8}-\d{6})(?:-(\d+))?$/;
    BackupRun = class {
      dir;
      piDir;
      home;
      now;
      constructor(piDir, home, now) {
        this.piDir = piDir;
        this.home = home;
        this.now = now;
      }
      /** Copy abs into this run's folder; returns the path relative to .pi-setup/backups/. */
      backup(abs) {
        const run2 = this.runDir();
        const inside2 = abs.startsWith(`${this.piDir}/`);
        const rel = inside2 ? relative9(this.piDir, abs) : `_home/${relative9(this.home, abs)}`;
        const target = join50(run2, rel);
        if (!existsSync26(target)) {
          mkdirSync17(dirname12(target), { recursive: true });
          backupCopy(abs, target);
        }
        return `${relative9(backupsDir(this.piDir), run2)}/${rel}`;
      }
      runDir() {
        if (this.dir) return this.dir;
        const base = backupsDir(this.piDir);
        mkdirSync17(base, { recursive: true });
        const stamp = timestamp(this.now);
        for (let n3 = 1; ; n3++) {
          const candidate = join50(base, n3 === 1 ? stamp : `${stamp}-${n3}`);
          try {
            mkdirSync17(candidate);
            this.dir = candidate;
            return candidate;
          } catch (error) {
            if (error.code !== "EEXIST") throw error;
          }
        }
      }
    };
  }
});

// src/apply.ts
import {
  chmodSync as chmodSync2,
  existsSync as existsSync27,
  lstatSync as lstatSync8,
  mkdirSync as mkdirSync18,
  readFileSync as readFileSync26,
  statSync as statSync19,
  symlinkSync,
  utimesSync as utimesSync3,
  writeFileSync as writeFileSync11
} from "node:fs";
import { dirname as dirname13, join as join51 } from "node:path";
function describe(action) {
  if (action.op === "install") return `install ${action.path}`;
  if (action.op === "keep") return `keep ${action.path} (changed since install; new version in ${action.newPath})`;
  if (action.op === "register") {
    const what = (action.jsonOps ?? []).map((o) => o.op === "array-add" ? String(o.value) : o.key).join(", ");
    return `register ${what || "changes"} in ${action.path}`;
  }
  return void 0;
}
async function sourceOf(ctx) {
  const git3 = async (args) => {
    const r2 = await ctx.run("git", ["-C", ctx.repoDir, ...args], { timeoutMs: 5e3 });
    return r2.code === 0 && r2.stdout.trim() ? r2.stdout.trim() : null;
  };
  return { release: await git3(["describe", "--tags", "--exact-match", "HEAD"]), commit: await git3(["rev-parse", "HEAD"]) };
}
function npmInputs(piDir) {
  const pkg = join51(piDir, "npm", "package.json");
  if (!existsSync27(pkg)) return void 0;
  const lock = join51(piDir, "npm", "package-lock.json");
  return { packageJson: fileSha(pkg) ?? "", ...fileSha(lock) ? { lock: fileSha(lock) } : {} };
}
function needsNpm(actions, piDir, manifest, force = false) {
  const npmDir = join51(piDir, "npm");
  const pkg = join51(npmDir, "package.json");
  const lock = join51(npmDir, "node_modules", ".package-lock.json");
  if (actions.some((a2) => a2.op === "install" && a2.path === pkg)) return true;
  if (!existsSync27(pkg)) return false;
  if (force || !existsSync27(join51(npmDir, "node_modules"))) return true;
  const known = manifest?.npm;
  if (known) {
    const now = npmInputs(piDir);
    return now?.packageJson !== known.packageJson || now?.lock !== known.lock;
  }
  if (!existsSync27(lock)) return true;
  return statSync19(pkg).mtimeMs > statSync19(lock).mtimeMs;
}
async function apply(ctx, actions, options, manifest) {
  const piDir = join51(ctx.home, ".pi", "agent");
  if (!options.quiet) {
    for (const action of actions) {
      const line = describe(action);
      if (line) ctx.out(line);
    }
  }
  if (options.dryRun) return { code: 0, wrote: false, written: /* @__PURE__ */ new Set() };
  const run2 = new Run(ctx, piDir, manifest, noSource());
  let code = 0;
  try {
    run2.source = await sourceOf(ctx);
    options.spinner?.message?.("Writing files");
    for (const action of actions) run2.execute(action);
    applyProfile(options, piDir, run2);
    if (options.quiet) {
      const installs = actions.filter((a2) => a2.op === "install");
      const detail = actions.map(describe).filter(Boolean).join("\n");
      if (detail && installs.length) appendLog(ctx, `
# files written ${ctx.now().toISOString()}
${detail}
`);
      if (installs.length) ctx.out(options.spinner ? `Wrote ${installs.length} files (${installs.filter((a2) => a2.existed).length} changed, ${run2.backedUp} backed up)` : `\u2713 Installed ${installs.length} files into ~/.pi/agent`);
    }
    if (options.components) run2.next.components = options.components;
    if (code === 0) {
      const npm2 = await runNpm(ctx, actions, options, piDir, manifest);
      code = npm2.code;
      if (npm2.ran) run2.wrote = true;
      if (npm2.ran && npm2.code === 0) {
        run2.next.npm = npmInputs(piDir);
        run2.linkPackageBins();
      }
    }
  } finally {
    run2.finish();
  }
  return { code, wrote: run2.wrote, written: run2.written };
}
function applyProfile(options, piDir, run2) {
  if (options.activeBefore === options.profile) return;
  const path2 = join51(piDir, "profiles", "ACTIVE");
  run2.execute({ op: "install", path: path2, content: Buffer.from(`${options.profile}
`), mode: 420, existed: options.activeBefore !== void 0 });
}
function npmChanged(actions, piDir, manifest, force) {
  return pinsMissing(piDir, selectedPins(piDir)) || needsNpm(actions, piDir, manifest, force);
}
async function runNpm(ctx, actions, options, piDir, manifest) {
  if (options.skipNpm) return { code: 0, ran: false };
  const selected = selectedPins(piDir);
  if (!npmChanged(actions, piDir, manifest, options.reinstallNpm)) {
    if (!options.quiet || options.spinner) ctx.out("npm packages up to date");
    return { code: 0, ran: false };
  }
  const args = ["install", ...selected.map(npmSpec), "--save-exact", "--legacy-peer-deps", "--no-audit", "--no-fund", "--loglevel=error"];
  const cwd = join51(piDir, "npm");
  options.spinner?.message?.("Installing npm packages");
  if (!options.spinner && options.quiet) ctx.out("\u2192 Installing pi packages\u2026");
  const result3 = await installPinnedNpm(ctx, args, cwd, { inherit: options.inheritNpm, selected });
  if (!options.inheritNpm) appendLog(ctx, `
$ npm ${args.join(" ")}
${result3.stdout}${result3.stderr}
[exit ${result3.code}]
`);
  if (result3.code === 0) {
    if (!options.spinner && options.quiet) ctx.out("\u2713 Installed pi packages");
    return { code: 0, ran: true };
  }
  if (!options.inheritNpm) ctx.err((result3.stdout + result3.stderr).trim().split("\n").slice(-15).join("\n"));
  ctx.err("Files installed; npm install failed: (cd ~/.pi/agent/npm && npm install --legacy-peer-deps)");
  return { code: 1, ran: true };
}
async function installPinnedNpm(ctx, args, cwd, options) {
  const path2 = join51(cwd, "package.json");
  const before = readFileSync26(path2);
  const pinned = pinnedNpmManifest(before, options.selected);
  if (!pinned) return ctx.run("npm", args, { cwd, inherit: options.inherit });
  let succeeded2 = false;
  try {
    const result3 = await ctx.run("npm", args, { cwd, inherit: options.inherit });
    succeeded2 = result3.code === 0;
    return result3;
  } finally {
    writeFileSync11(path2, succeeded2 ? pinned : before);
  }
}
function readActive(piDir) {
  const file = join51(piDir, "profiles", "ACTIVE");
  return existsSync27(file) ? readFileSync26(file, "utf8").trim() : void 0;
}
var KEEP_RUNS, modeOf, Run;
var init_apply = __esm({
  "src/apply.ts"() {
    init_install_log();
    init_packages();
    init_fsx();
    init_backups();
    init_manifest();
    KEEP_RUNS = 10;
    modeOf = (path2) => statSync19(path2).mode & 4095;
    Run = class {
      backups;
      next;
      /** Files this run wrote or adopted; only these may be chmodded or recorded. */
      written = /* @__PURE__ */ new Set();
      wrote = false;
      source;
      dirs = /* @__PURE__ */ new Set();
      ctx;
      piDir;
      old;
      constructor(ctx, piDir, old, source) {
        this.ctx = ctx;
        this.piDir = piDir;
        this.old = old;
        this.source = source;
        this.backups = new BackupRun(piDir, ctx.home, ctx.now());
        this.next = old ? structuredClone(old) : emptyManifest(ctx.now());
      }
      ensureDir(dir) {
        const missing = [];
        for (let d = dir; d.startsWith(`${this.ctx.home}/`) && !existsSync27(d); d = dirname13(d)) missing.push(d);
        mkdirSync18(dir, { recursive: true });
        for (const m2 of missing) this.dirs.add(homeRel(this.ctx.home, m2));
      }
      backedUp = 0;
      backupIfThere(path2) {
        if (!existsSync27(path2) || !statSync19(path2).isFile()) return void 0;
        this.backedUp++;
        return this.backups.backup(path2);
      }
      rel(path2) {
        return homeRel(this.ctx.home, path2);
      }
      /** Write one action, then record it. */
      execute(action) {
        if (action.op === "install") this.install(action);
        else if (action.op === "register") this.register(action);
        else if (action.op === "keep") this.keep(action);
        else if (action.op === "adopt") this.adopt(action.path);
        else if (action.op === "symlink") this.symlink(action);
        else this.chmodX(action.path);
      }
      install(a2) {
        const backup = a2.existed ? this.backupIfThere(a2.path) : void 0;
        const priorSha = fileSha(a2.path);
        this.ensureDir(dirname13(a2.path));
        if (/\/(user\.json|settings\.json|ACTIVE)$/.test(a2.path)) {
          atomicWrite(a2.path, a2.content, a2.mode);
        } else {
          writeFileSync11(a2.path, a2.content);
          chmodSync2(a2.path, a2.mode);
        }
        if (a2.mtimeMs !== void 0) utimesSync3(a2.path, a2.mtimeMs / 1e3, a2.mtimeMs / 1e3);
        this.wrote = true;
        if (a2.merge === "user-json") this.recordJson(a2.path, a2.content, priorSha, !a2.existed, backup, a2.jsonOps ?? []);
        else this.recordFile(a2.path, a2.content, backup);
      }
      /** Record a file this run wrote, with the hash of the bytes it wrote. */
      recordFile(path2, content, backup) {
        const rel = this.rel(path2);
        const entry2 = this.next.files[rel] ?? { sha256: "", mode: 0, source: this.source, origin: backup ? "replaced" : "new", ...backup ? { backup } : {} };
        entry2.sha256 = sha256(content);
        entry2.mode = modeOf(path2);
        entry2.source = this.source;
        delete entry2.pending;
        this.next.files[rel] = entry2;
        this.written.add(path2);
      }
      /** priorSha is the hash on disk just before this run wrote; a mismatch with the recorded one means the user edited the file. */
      recordJson(path2, content, priorSha, created, backup, ops) {
        const rel = this.rel(path2);
        const entry2 = this.next.json[rel] ?? { created, sha256After: "", ops: [] };
        if (this.next.json[rel] && priorSha !== entry2.sha256After) entry2.edited = true;
        if (backup && !entry2.created && !entry2.backup) entry2.backup = backup;
        for (const op of ops) {
          if (op.op === "set") recordSet(entry2, op);
          else recordArrayAdd(entry2, op);
        }
        entry2.sha256After = sha256(content);
        this.next.json[rel] = entry2;
      }
      register(a2) {
        const file = this.next.files[this.rel(a2.path)];
        const priorSha = fileSha(a2.path);
        const unmodified = Boolean(file) && priorSha === file.sha256;
        const backup = a2.existed ? this.backupIfThere(a2.path) : void 0;
        this.ensureDir(dirname13(a2.path));
        atomicWrite(a2.path, a2.content, a2.mode);
        this.wrote = true;
        if (file && (unmodified || !a2.existed)) {
          this.recordFile(a2.path, a2.content, void 0);
          this.recordJson(a2.path, a2.content, priorSha, true, void 0, a2.jsonOps ?? []);
        } else {
          this.recordJson(a2.path, a2.content, priorSha, false, backup, a2.jsonOps ?? []);
        }
      }
      keep(a2) {
        if (a2.write) {
          this.ensureDir(dirname13(a2.newPath));
          atomicWrite(a2.newPath, a2.content, a2.mode);
          this.wrote = true;
        }
        const entry2 = this.next.files[this.rel(a2.path)];
        const pending2 = { path: this.rel(a2.newPath), sha256: sha256(a2.content) };
        if (entry2) entry2.pending = pending2;
        else if (existsSync27(a2.newPath)) this.next.pendingNew = { ...this.next.pendingNew, [pending2.path]: pending2.sha256 };
      }
      adopt(path2) {
        const rel = this.rel(path2);
        const entry2 = this.next.files[rel];
        if (!entry2) {
          this.next.files[rel] = { sha256: fileSha(path2) ?? "", mode: modeOf(path2), source: this.source, origin: "adopted" };
        } else {
          const sha2 = fileSha(path2) ?? "";
          if (sha2 !== entry2.sha256) {
            entry2.sha256 = sha2;
            entry2.source = this.source;
          }
          entry2.mode = modeOf(path2);
          delete entry2.pending;
        }
        this.written.add(path2);
      }
      linkPackageBins() {
        for (const link of packageBinLinks(this.piDir, this.ctx.home)) this.execute({ op: "symlink", ...link });
      }
      symlink(a2) {
        try {
          lstatSync8(a2.path);
          return;
        } catch {
        }
        this.ensureDir(dirname13(a2.path));
        symlinkSync(a2.target, a2.path);
        this.wrote = true;
        this.next.symlinks[this.rel(a2.path)] = { target: this.rel(a2.target) };
      }
      /** Only for a file this run wrote or adopted; a kept (user-modified) file is never touched. */
      chmodX(path2) {
        if (!this.written.has(path2) || !existsSync27(path2)) return;
        const mode = statSync19(path2).mode;
        if ((mode & 73) === 0) {
          chmodSync2(path2, mode | 73);
          this.wrote = true;
        }
        const entry2 = this.next.files[this.rel(path2)];
        if (entry2) entry2.mode = modeOf(path2);
      }
      /** Save the manifest and prune old backups. */
      finish() {
        for (const rel of [...this.dirs].sort()) if (!this.next.dirs.includes(rel)) this.next.dirs.push(rel);
        if (this.wrote) this.next.source = this.source;
        const hasEntries = Object.keys(this.next.files).length + Object.keys(this.next.json).length + Object.keys(this.next.symlinks).length > 0;
        if (this.old || hasEntries) saveIfChanged(this.piDir, this.old, this.next, this.ctx.now());
        try {
          prune2(this.piDir, KEEP_RUNS, pinnedBackups(this.next), false);
        } catch (error) {
          this.ctx.err(`warning: could not prune old backups: ${error.message}`);
        }
      }
    };
  }
});

// src/prereqs.ts
import { accessSync as accessSync2, constants as constants3, readFileSync as readFileSync27 } from "node:fs";
import { delimiter as delimiter2, join as join52 } from "node:path";
function packageManager(ctx) {
  if (ctx.platform === "darwin") return ctx.which("brew") ? "brew" : void 0;
  if (ctx.platform !== "linux") return void 0;
  if (ctx.which("apt-get")) return "apt";
  return ctx.which("dnf") ? "dnf" : void 0;
}
function formatCommand(argv) {
  return argv.map((a2) => /^[A-Za-z0-9_@%+=:,./^~-]+$/.test(a2) ? a2 : `'${a2.replaceAll("'", "'\\''")}'`).join(" ");
}
function planPrereqs(ctx, input) {
  const manager = packageManager(ctx);
  const sudo = input.isRoot ? [] : input.interactive ? ["sudo"] : ["sudo", "-n"];
  const missing = TOOLS.filter((t2) => input.tools.includes(t2.tool) && !ctx.which(t2.tool));
  const installable = missing.filter((t2) => manager && t2[manager]);
  const manual = missing.filter((t2) => !installable.includes(t2)).map((t2) => ({ tool: t2.tool, link: t2.link }));
  if (!manager || !installable.length) return { steps: [], manual };
  const packages2 = [...new Set(installable.map((t2) => t2[manager]))];
  const steps = pm(manager, packages2, sudo).map((argv, i2) => ({
    id: `${manager}-${i2}`,
    label: argv.includes("update") ? "Refresh the package list" : `Install ${installable.map((t2) => t2.tool).join(", ")}`,
    argv,
    sudo: argv[0] === "sudo",
    system: true
  }));
  if (manager === "apt" && installable.some((t2) => t2.tool === "fd")) {
    steps.push({ id: "fd-link", label: "Make fd available as `fd`", argv: ["sh", "-c", FD_LINK], sudo: false, system: false });
  }
  return { steps, manual };
}
function compareVersions(a2, b) {
  for (let i2 = 0; i2 < 3; i2++) if ((a2[i2] ?? 0) !== (b[i2] ?? 0)) return (a2[i2] ?? 0) - (b[i2] ?? 0);
  return 0;
}
function piMinimum(repoDir2) {
  try {
    const pkg = JSON.parse(readFileSync27(join52(repoDir2, "agent/npm-package.json"), "utf8"));
    const range = pkg.dependencies?.[PI_PACKAGE];
    const min = range ? parseVersion(range) : void 0;
    return range && min ? { range, min } : void 0;
  } catch {
    return void 0;
  }
}
function piArgv(ctx, range, prefix) {
  const onPath = prefix !== void 0 && (ctx.env.PATH ?? "").split(delimiter2).includes(join52(prefix, "bin"));
  const user = prefix === void 0 || !writable(prefix) || !onPath;
  return ["npm", "install", "-g", ...user ? ["--prefix", join52(ctx.home, ".local")] : [], `${PI_PACKAGE}@${range}`];
}
async function piStep(ctx, probeVersion = true) {
  const pin = piMinimum(ctx.repoDir);
  const range = pin?.range ?? "latest";
  if (ctx.which("pi")) {
    if (!pin || !probeVersion) return {};
    const out = await ctx.run("pi", ["--version"], { timeoutMs: 8e3 });
    const have = parseVersion(`${out.stdout}
${out.stderr}`);
    if (!have) return { warning: "pi is installed but its version could not be read; leaving it as is" };
    if (compareVersions(have, pin.min) >= 0) return {};
  }
  const prefix = await ctx.run("npm", ["prefix", "-g"], { timeoutMs: 8e3 });
  const globalPrefix = prefix.code === 0 ? prefix.stdout.trim() || void 0 : void 0;
  const argv = piArgv(ctx, range, globalPrefix);
  const piPrefix = argv.includes("--prefix") ? join52(ctx.home, ".local") : globalPrefix;
  return { step: { id: "pi", label: "Install pi", argv, sudo: false, system: false, piPrefix } };
}
function installCommand(ctx, tool) {
  const range = piMinimum(ctx.repoDir)?.range ?? "latest";
  if (tool === "pi") return formatCommand(["npm", "install", "-g", `${PI_PACKAGE}@${range}`]);
  const def = TOOLS.find((t2) => t2.tool === tool);
  const manager = packageManager(ctx);
  if (def && manager && def[manager]) {
    const cmd = pm(manager, [def[manager]], ["sudo"]).map(formatCommand);
    const last = cmd[cmd.length - 1];
    const link = manager === "apt" && tool === "fd" ? " && mkdir -p ~/.local/bin && ln -s /usr/bin/fdfind ~/.local/bin/fd" : "";
    return `${last}${link}`;
  }
  return def ? `install it from ${def.link}` : `install ${tool}`;
}
var TOOLS, EXTRA_TOOLS, EXTRA_LINKS, PI_PACKAGE, isRequired, shownCommand, pm, FD_LINK, parseVersion, writable;
var init_prereqs = __esm({
  "src/prereqs.ts"() {
    TOOLS = [
      { tool: "gh", required: true, brew: "gh", apt: "gh", dnf: "gh", link: "https://cli.github.com" },
      { tool: "jq", required: true, brew: "jq", apt: "jq", dnf: "jq", link: "https://jqlang.org/download/" },
      { tool: "rg", required: true, brew: "ripgrep", apt: "ripgrep", dnf: "ripgrep", link: "https://github.com/BurntSushi/ripgrep#installation" },
      { tool: "fd", required: true, brew: "fd", apt: "fd-find", dnf: "fd-find", link: "https://github.com/sharkdp/fd#installation" },
      { tool: "python3", required: true, brew: "python", apt: "python3", dnf: "python3", link: "https://www.python.org/downloads/" },
      { tool: "git", required: true, brew: "git", apt: "git", dnf: "git", link: "https://git-scm.com/downloads" },
      // gitleaks is not in Ubuntu 24.04's default apt sources, so only Homebrew installs it; elsewhere it is a link.
      { tool: "gitleaks", required: false, brew: "gitleaks", link: "https://github.com/gitleaks/gitleaks#installing" },
      { tool: "tmux", required: false, brew: "tmux", apt: "tmux", dnf: "tmux", link: "https://github.com/tmux/tmux/wiki/Installing" },
      { tool: "npm", required: true, brew: "node", link: "https://nodejs.org" },
      { tool: "node", required: true, brew: "node", link: "https://nodejs.org" },
      { tool: "docker", required: false, link: "https://docs.docker.com/get-docker/" },
      { tool: "cs-mcp", required: false, link: "https://github.com/empear-analytics/codescene-mcp#installation" },
      { tool: "rtk", required: false, link: "https://github.com/rtk-ai/rtk#installation" }
    ];
    EXTRA_TOOLS = { "secret-sweep": "gitleaks", lanes: "tmux" };
    EXTRA_LINKS = { "docker-guardian": "docker", codescene: "cs-mcp" };
    PI_PACKAGE = "@earendil-works/pi-coding-agent";
    isRequired = (tool) => TOOLS.find((t2) => t2.tool === tool)?.required ?? false;
    shownCommand = (argv) => formatCommand(argv[0] === "sudo" && argv[1] === "-n" ? ["sudo", ...argv.slice(2)] : argv);
    pm = (manager, packages2, sudo) => {
      if (manager === "brew") return [["brew", "install", ...packages2]];
      if (manager === "dnf") return [[...sudo, "dnf", "install", "-y", ...packages2]];
      return [[...sudo, "apt-get", "update"], [...sudo, "apt-get", "install", "-y", ...packages2]];
    };
    FD_LINK = 'mkdir -p "$HOME/.local/bin" && t="$HOME/.local/bin/fd" && { if [ -L "$t" ] && [ "$(readlink "$t")" = /usr/bin/fdfind ]; then :; elif [ -e "$t" ] || [ -L "$t" ]; then echo "fd: $t already exists; not replacing it" >&2; else ln -s /usr/bin/fdfind "$t"; fi; }';
    parseVersion = (text4) => {
      const m2 = /(\d+)\.(\d+)\.(\d+)/.exec(text4);
      return m2 ? [Number(m2[1]), Number(m2[2]), Number(m2[3])] : void 0;
    };
    writable = (dir) => {
      try {
        accessSync2(dir, constants3.W_OK);
        return true;
      } catch {
        return false;
      }
    };
  }
});

// src/shell-path.ts
import { appendFileSync as appendFileSync3, copyFileSync as copyFileSync4, mkdirSync as mkdirSync19, readFileSync as readFileSync28 } from "node:fs";
import { basename as basename8, delimiter as delimiter3, dirname as dirname14, join as join53, resolve as resolve13 } from "node:path";
function missingBinDirs(ctx) {
  const paths = (ctx.env.PI_SETUP_USER_PATH ?? ctx.env.PATH ?? "").split(delimiter3).map((p) => resolve13(ctx.cwd, p));
  return [".local/bin", ".pi/agent/bin"].filter((p) => !paths.includes(join53(ctx.home, p)));
}
function shellPath(ctx) {
  const shell = basename8(ctx.env.SHELL ?? "sh");
  if (shell === "fish") return { file: join53(ctx.home, ".config/fish/config.fish"), snippet: 'fish_add_path "$HOME/.local/bin" "$HOME/.pi/agent/bin"' };
  const rc = shell === "zsh" ? ".zshrc" : shell === "bash" ? ctx.platform === "darwin" ? ".bash_profile" : ".bashrc" : ".profile";
  return { file: join53(ctx.home, rc), snippet: 'export PATH="$HOME/.local/bin:$HOME/.pi/agent/bin:$PATH"' };
}
function pathEditLine(ctx) {
  if (!missingBinDirs(ctx).length) return void 0;
  return `Add ~/.local/bin and ~/.pi/agent/bin to PATH in ${shellPath(ctx).file.replace(ctx.home, "~")}`;
}
function pathFixCommand(ctx) {
  const { file, snippet } = shellPath(ctx);
  return `echo '${snippet}' >> ${tilde(ctx, file)}`;
}
function configureShellPath(ctx, edit, dryRun, guided = false) {
  if (!missingBinDirs(ctx).length) return;
  const { file, snippet } = shellPath(ctx);
  if (guided && !edit) return;
  if (!edit) {
    if (!guided && dryRun) ctx.out(`PATH: not set up. To fix it: ${pathFixCommand(ctx)}`);
    return;
  }
  if (dryRun) {
    ctx.out(`would append PATH snippet to ${tilde(ctx, file)} (the file is backed up first)`);
    return;
  }
  let text4 = "";
  try {
    text4 = readFileSync28(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (text4.split("\n").includes(snippet)) return;
  mkdirSync19(dirname14(file), { recursive: true });
  const backup = text4 ? `${file}.pi-setup-bak-${timestamp(ctx.now())}` : void 0;
  if (backup) copyFileSync4(file, backup);
  appendFileSync3(file, `
# pi-setup tools
${snippet}
`);
  if (!guided) ctx.out(`\u2713 Added ~/.local/bin and ~/.pi/agent/bin to PATH in ${tilde(ctx, file)}${backup ? ` (backup: ${tilde(ctx, backup)})` : ""}`);
}
var PATH_EDIT_DEFAULT, tilde;
var init_shell_path = __esm({
  "src/shell-path.ts"() {
    init_fsx();
    PATH_EDIT_DEFAULT = true;
    tilde = (ctx, path2) => path2.replace(ctx.home, "~");
  }
});

// src/profiles.ts
import { existsSync as existsSync28, readdirSync as readdirSync19, readFileSync as readFileSync29 } from "node:fs";
import { join as join54 } from "node:path";
function profilesDir(repoDir2) {
  return join54(repoDir2, "agent", "profiles");
}
function profileNames(repoDir2) {
  const dir = profilesDir(repoDir2);
  if (!existsSync28(dir)) return [];
  return readdirSync19(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
}
function stringList(value) {
  return Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
}
function loadProfiles(repoDir2) {
  const metas = [];
  for (const name of profileNames(repoDir2)) {
    const file = join54(profilesDir(repoDir2), name, "profile.json");
    if (!existsSync28(file)) continue;
    const data = JSON.parse(readFileSync29(file, "utf8"));
    metas.push({
      name,
      summary: typeof data.summary === "string" ? data.summary : "",
      requires: stringList(data.requires),
      uses: stringList(data.uses),
      rank: typeof data.rank === "number" ? data.rank : 0
    });
  }
  return metas;
}
function chooseProfile(ready3, profiles) {
  const fit = profiles.filter((p) => p.requires.every((r2) => ready3.has(r2))).sort((a2, b) => b.rank - a2.rank)[0];
  const name = fit?.name ?? FALLBACK_PROFILE;
  return { name, reason: reasonFor(ready3, name), provisional: !fit, source: "chooser" };
}
function reasonFor(ready3, name) {
  const claude = ready3.has("anthropic");
  const gpt = ready3.has("openai-codex");
  const kimi = ready3.has("kimi-coding");
  if (claude && gpt && kimi) return "you have Claude, ChatGPT and Kimi: each role goes where it is strongest";
  if (claude && gpt) return `you have Claude and ChatGPT; ${name} keeps its configured model routing`;
  if (gpt && !claude) return `only ChatGPT is logged in: ${name} keeps every role on GPT`;
  if (claude) return `only Claude is logged in: ${name} keeps every role on Claude`;
  return "log in with /login in pi, then rerun ./install.sh --profile auto";
}
function kimiNote(profile3, ready3) {
  if (!profile3?.uses.includes("kimi-coding") || ready3.has("kimi-coding")) return void 0;
  return "Kimi is not logged in: the Kimi roles fall back to GPT.";
}
function missingLogins(profile3, ready3) {
  return (profile3?.requires ?? []).filter((r2) => !ready3.has(r2)).map((r2) => PROVIDER_LABELS[r2] ?? r2);
}
function pinnedModels(profileDir) {
  const pins = /* @__PURE__ */ new Set();
  for (const file of listFiles(join54(profileDir, "agents")).filter((f) => f.endsWith(".md"))) {
    const text4 = readFileSync29(join54(profileDir, "agents", file), "utf8");
    const match = /^model:\s*(\S+)/m.exec(text4);
    if (match) pins.add(match[1]);
  }
  return [...pins].sort();
}
function pinWarnings(pins, ready3, catalog) {
  if (!catalog || catalog.size === 0) return [];
  return pins.filter((pin) => ready3.has(pin.split("/")[0]) && !catalog.has(pin)).map((pin) => `Pinned model ${pin} is not in this pi's model catalog.`);
}
function overlayFor(repoDir2, name, settings3) {
  const base = join54(profilesDir(repoDir2), name);
  if (!existsSync28(base)) throw new SetupError(`unknown profile '${name}'. available: ${profileNames(repoDir2).join(", ")}`);
  const sources = /* @__PURE__ */ new Map();
  for (const [sub, ext] of [["agents", ".md"], ["workflows", ".js"]]) {
    for (const file of listFiles(join54(base, sub))) {
      if (!file.includes("/") && file.endsWith(ext)) sources.set(`${sub}/${file}`, join54(base, sub, file));
    }
  }
  const routingPath = join54(base, "routing.md");
  return { sources, routing: existsSync28(routingPath) ? render(readFileSync29(routingPath), settings3) : void 0 };
}
function markerLines(text4) {
  const start2 = text4.indexOf(START);
  const end = text4.indexOf(END);
  if (start2 < 0 || end < 0 || end < start2) return void 0;
  const bodyStart = text4.indexOf("\n", start2) + 1;
  if (bodyStart === 0 || bodyStart > end) return void 0;
  const nl = text4.indexOf("\n", end);
  return { start: start2, bodyStart, end, endLineEnd: nl < 0 ? text4.length : nl };
}
function hasRoutingMarkers(content) {
  return markerLines(content.toString("utf8")) !== void 0;
}
function spliceRouting(agentsMd2, routing, live) {
  const text4 = agentsMd2.toString("utf8");
  const m2 = markerLines(text4);
  if (!m2) throw new SetupError("routing markers not found in AGENTS.md");
  const l2 = live ? markerLines(live.toString("utf8")) : void 0;
  const liveText = live?.toString("utf8") ?? "";
  const startLine = l2 ? liveText.slice(l2.start, l2.bodyStart) : text4.slice(m2.start, m2.bodyStart);
  const endLine = l2 ? liveText.slice(l2.end, l2.endLineEnd) : text4.slice(m2.end, m2.endLineEnd);
  return Buffer.from(text4.slice(0, m2.start) + startLine + routing.toString("utf8") + endLine + text4.slice(m2.endLineEnd), "utf8");
}
function profileOption(meta, ready3, recommended, provisional = false) {
  const optional = meta.uses.filter((id) => !meta.requires.includes(id));
  const needs = `Needs: ${meta.requires.map(labelOf).join(", ")}${optional.length ? `; optional: ${optional.map(labelOf).join(", ")}` : ""}`;
  const label = `${meta.name}${recommended ? " (recommended)" : ""} \xB7 ${needs}`;
  const missing = meta.requires.filter((id) => !ready3.has(id));
  if (missing.length === 0) return { label, hint: meta.summary, disabled: false };
  if (provisional) return { label, hint: "installs now; log in later and run ./install.sh --profile auto", disabled: false };
  return { label, hint: `needs ${missing.map(labelOf).join(" and ")} login`, disabled: true };
}
var START, END, FALLBACK_PROFILE, labelOf;
var init_profiles = __esm({
  "src/profiles.ts"() {
    init_settings();
    init_fsx();
    init_types();
    START = "<!-- pi-profile:routing:start";
    END = "<!-- pi-profile:routing:end -->";
    FALLBACK_PROFILE = "balanced";
    labelOf = (id) => PROVIDER_LABELS[id] ?? id;
  }
});

// src/components.ts
import { existsSync as existsSync29, readdirSync as readdirSync20, readFileSync as readFileSync30, statSync as statSync20 } from "node:fs";
import { join as join55 } from "node:path";
function available(id, ctx) {
  if (id === "docker-guardian") return ctx.platform === "darwin" ? true : "needs Docker Desktop on macOS";
  if (["secret-sweep", "disk-growth", "holds"].includes(id)) return ctx.platform === "darwin" ? true : "its schedule is a macOS launchd job";
  if (id === "lanes") return ctx.which("git") ? true : "needs git";
  if (id === "cleanup") return ctx.platform === "darwin" || ctx.which("systemctl") ? true : "needs launchd (macOS) or systemd";
  return true;
}
function detectedChoice(id, input) {
  if (id === "lanes" && input.existingInstall) return { on: false, source: "default" };
  return { on: Boolean(input.detected[id]), source: "detected" };
}
function resolveComponents(input) {
  const out = {};
  for (const def of COMPONENTS) {
    const { id } = def;
    if (input.flags && id in input.flags) out[id] = { on: input.flags[id], source: "flag" };
    else if (input.answers && id in input.answers) out[id] = { on: input.answers[id], source: "prompt" };
    else if (input.saved?.[id]) out[id] = { on: input.saved[id].on === true, source: "saved" };
    else if (!def.service && input.current?.[id]) out[id] = { on: true, source: "installed" };
    else if (def.service && !input.interactive) out[id] = { on: false, source: "default" };
    else out[id] = detectedChoice(id, input);
  }
  return out;
}
function currentState(ctx) {
  const piDir = join55(ctx.home, ".pi", "agent");
  const mcp = readJson(join55(piDir, "mcp-adapter.json"));
  const servers = mcp?.mcpServers;
  const packages2 = readJson(join55(piDir, "settings.json"))?.packages;
  return {
    cratis: existsSync29(join55(piDir, "extensions", "cratis-cli-guard.ts")),
    codescene: typeof servers === "object" && servers !== null && "codescene" in servers,
    web: Array.isArray(packages2) && packages2.some(isWebPackage)
  };
}
function isDir(path2) {
  try {
    return statSync20(path2).isDirectory();
  } catch {
    return false;
  }
}
function hasCratisDir(root) {
  const entries = (dir) => {
    try {
      return readdirSync20(dir).slice(0, LIMIT);
    } catch {
      return [];
    }
  };
  for (const a2 of entries(root)) {
    if (a2 === ".cratis") return true;
    const one = join55(root, a2);
    if (!isDir(one)) continue;
    if (entries(one).some((b) => b === ".cratis" && isDir(join55(one, b)))) return true;
  }
  return false;
}
function lanesBackendFound(ctx) {
  if (ctx.which("tmux")) return true;
  if (ctx.platform !== "darwin") return false;
  return ["Apple_Terminal", "iTerm.app"].includes(ctx.env.TERM_PROGRAM ?? "") || Boolean(ctx.which("osascript"));
}
function detectDefaults(ctx, detection, reposRoot) {
  const cratis = detection.github.orgs.some((o) => o.toLowerCase() === "cratis") || isDir(join55(reposRoot, "cratis")) || isDir(join55(reposRoot, "Cratis")) || hasCratisDir(reposRoot);
  return {
    "docker-guardian": ctx.platform === "darwin" && Boolean(ctx.which("docker")),
    cleanup: ctx.platform === "darwin" || Boolean(ctx.which("systemctl")),
    "secret-sweep": ctx.platform === "darwin" && Boolean(ctx.which("gitleaks")),
    "disk-growth": ctx.platform === "darwin",
    holds: false,
    codescene: Boolean(ctx.which("cs-mcp")) || Boolean(ctx.env.CS_ACCESS_TOKEN),
    cratis,
    web: true,
    lanes: lanesBackendFound(ctx)
  };
}
function hintFor(def, on, source = "detected") {
  const why = {
    "docker-guardian": ["docker found", "no docker found"],
    cleanup: ["a scheduler is available", "no scheduler found"],
    "secret-sweep": ["gitleaks found", "gitleaks not found"],
    "disk-growth": ["macOS launchd available", "needs macOS launchd"],
    holds: ["macOS launchd available", "opt-in on macOS"],
    codescene: ["cs-mcp or a token found", "no cs-mcp or token found"],
    cratis: ["Cratis repos found", "no Cratis repos found"],
    web: ["on by default", "off"],
    lanes: ["on: backend found", "no tmux or macOS Terminal found"]
  };
  if (def.id === "lanes" && source !== "detected") return `${on ? "on" : "off"}: ${source === "flag" ? "set by flag" : "your choice"}; ${def.explain}`;
  const [yes, no] = why[def.id];
  return on ? `${yes}; ${def.explain}` : `off: ${no}; ${def.explain}`;
}
function isCratisFile(rel) {
  return rel === "extensions/cratis-cli-guard.ts" || rel === "lib/cratis-cli-guard.test.ts" || rel === "agents/cratis-cli.md" || rel === "bin/cratis-local-run" || /^profiles\/[^/]+\/agents\/cratis-cli\.md$/.test(rel);
}
function dropExtensions(content, names) {
  const text4 = content.toString("utf8");
  const fm = /^---\n[\s\S]*?\n---/.exec(text4);
  if (!fm) return content;
  const head = fm[0].replace(/^(extensions:\s*\[)([^\]\n]*)(\])/m, (_m, a2, list, b) => `${a2}${list.split(",").map((s) => s.trim()).filter((s) => s && !names.includes(s)).join(", ")}${b}`);
  return head === fm[0] ? content : Buffer.from(head + text4.slice(fm[0].length), "utf8");
}
function stripSections(buf, offIds) {
  let text4 = buf.toString("utf8");
  const warnings = [];
  for (const id of offIds) {
    const s = markerRe(id, "start").exec(text4);
    const e = markerRe(id, "end").exec(text4);
    if (!s || !e || e.index < s.index) {
      warnings.push(`AGENTS.md has no pi-setup:${id} markers; its ${id} section stays`);
      continue;
    }
    let end = text4.indexOf("\n", e.index);
    end = end < 0 ? text4.length : end + 1;
    if (text4[end] === "\n") end += 1;
    text4 = text4.slice(0, s.index) + text4.slice(end);
  }
  return { content: Buffer.from(text4, "utf8"), warnings };
}
function codesceneNotes(ctx) {
  return [
    ...ctx.env.CS_ACCESS_TOKEN ? [] : ["CodeScene: set CS_ACCESS_TOKEN in your shell profile (pi-setup never stores it)"],
    ...ctx.which("cs-mcp") ? [] : [`install cs-mcp: ${CS_REPO}#readme`],
    `CodeScene skills are not bundled: copy ${CS_SKILLS.join(", ")} from ${CS_REPO}/tree/main/skills to ~/.agents/skills/`
  ];
}
var COMPONENT_IDS, COMPONENTS, isComponentId, readJson, BROWSER_PACKAGE, WEB_PACKAGES, isWebPackage, isWebPackageOp, LIMIT, markerRe, CS_REPO, CS_SKILLS;
var init_components = __esm({
  "src/components.ts"() {
    init_settings();
    COMPONENT_IDS = ["docker-guardian", "cleanup", "secret-sweep", "disk-growth", "holds", "codescene", "cratis", "web", "lanes"];
    COMPONENTS = [
      { id: "docker-guardian", label: "docker-guardian", explain: "restarts a hung Docker Desktop every 2 minutes (macOS launchd)", service: true },
      { id: "cleanup", label: "cleanup schedule", explain: "daily disk cleanup of pi's caches (launchd or systemd timer)", service: true },
      { id: "secret-sweep", label: "secret-sweep", explain: "daily scan of pi sessions for leaked secrets (macOS launchd; needs gitleaks)", service: true },
      { id: "disk-growth", label: "disk-growth alert", explain: "every minute: alerts when free disk drops 5 GiB within 5 minutes and names the top writers (macOS launchd)", service: true },
      { id: "holds", label: "holds sweep", explain: "checks protective holds every five minutes and notifies the owner or coordinator (macOS launchd)", service: true },
      { id: "codescene", label: "CodeScene", explain: "Code Health MCP server and policy in AGENTS.md (needs cs-mcp and a token)", service: false },
      { id: "cratis", label: "Cratis conventions", explain: "Cratis rules, cratis-cli guard and agent, and the Cratis sections of AGENTS.md", service: false },
      { id: "lanes", label: "lanes", explain: "run several pi sessions in parallel, coordinated by one session", service: false },
      { id: "web", label: "browser and web tools", explain: "pi-web-access and pi-browser-use (the browser may download on first use)", service: false }
    ];
    isComponentId = (id) => COMPONENT_IDS.includes(id);
    readJson = (path2) => {
      try {
        const data = JSON.parse(readFileSync30(path2, "utf8"));
        return typeof data === "object" && data !== null && !Array.isArray(data) ? data : void 0;
      } catch {
        return void 0;
      }
    };
    BROWSER_PACKAGE = { source: "npm:pi-browser-use", extensions: [] };
    WEB_PACKAGES = ["npm:pi-web-access", BROWSER_PACKAGE];
    isWebPackage = (value) => WEB_PACKAGES.some((p) => packageSource(p) === packageSource(value));
    isWebPackageOp = (op) => op.key === "packages" && (op.op === "array-add" && isWebPackage(op.value) || op.op === "array-replace" && isWebPackage(op.after));
    LIMIT = 200;
    markerRe = (id, which) => new RegExp(`^<!-- pi-setup:${id}:${which}\\b[^\\n]*-->[ \\t]*$`, "m");
    CS_REPO = "https://github.com/codescene-oss/codescene-mcp-server";
    CS_SKILLS = [
      "explaining-code-health",
      "guiding-refactoring-with-code-health",
      "making-the-business-case-for-code-health",
      "prioritizing-technical-debt",
      "risk-based-testing-with-code-health",
      "routing-work-with-code-ownership",
      "safeguarding-ai-generated-code"
    ];
  }
});

// src/plan.ts
import { existsSync as existsSync30, lstatSync as lstatSync9, readdirSync as readdirSync21, readFileSync as readFileSync31, readlinkSync as readlinkSync2, statSync as statSync21 } from "node:fs";
import { join as join56 } from "node:path";
function fromSource(src, settings3) {
  const raw = readFileSync31(src);
  const st = statSync21(src);
  const mode = st.mode & 4095;
  return hasTokens(raw) ? { content: src.endsWith("/pi-phase/config.json") ? Buffer.from(raw.toString("utf8").split("{{REPOS_ROOT}}").join(JSON.stringify(settings3.reposRoot).slice(1, -1))) : render(raw, settings3), mode } : { content: raw, mode, mtimeMs: st.mtimeMs };
}
function sameBytes(dest, content) {
  return existsSync30(dest) && statSync21(dest).isFile() && readFileSync31(dest).equals(content);
}
function put(actions, dest, desired) {
  if (sameBytes(dest, desired.content)) {
    actions.push({ op: "adopt", path: dest });
    return;
  }
  actions.push({ op: "install", path: dest, existed: existsSync30(dest), ...desired });
}
function putSource(actions, src, dest, settings3) {
  put(actions, dest, fromSource(src, settings3));
}
function putTree(actions, srcDir, destDir, settings3, overlay, prefix = "", filter = NO_FILTER, treeRel = "") {
  const files2 = new Set(listFiles(srcDir));
  for (const [rel, src] of overlay ?? []) if (rel.startsWith(prefix)) files2.add(rel.slice(prefix.length));
  for (const rel of [...files2].sort()) {
    const full = `${treeRel}${rel}`;
    if (full === "pi-phase/config.local.json" || filter.skip(full)) continue;
    const src = overlay?.get(`${prefix}${rel}`) ?? join56(srcDir, rel);
    const desired = fromSource(src, settings3);
    const content = filter.transform(full, desired.content);
    put(actions, join56(destDir, rel), content === desired.content ? desired : { content, mode: desired.mode });
  }
}
function userJsonAction(actions, piDir, settings3) {
  const path2 = join56(piDir, "user.json");
  const existing = readSettings(path2);
  const merged = mergeUserJson(existing, settings3);
  if (existsSync30(path2) && deepEqual(existing, merged)) return;
  const jsonOps = [];
  for (const key of ["githubUser", "reposRoot"]) {
    if (key in existing && deepEqual(existing[key], merged[key])) continue;
    jsonOps.push({ op: "set", key, before: key in existing ? { present: true, value: existing[key] } : { present: false }, after: merged[key] });
  }
  actions.push({
    op: "install",
    path: path2,
    existed: existsSync30(path2),
    mode: 420,
    merge: "user-json",
    jsonOps,
    content: Buffer.from(`${JSON.stringify(merged, null, 2)}
`)
  });
}
function agentsMd(input, live) {
  const base = fromSource(join56(input.repoDir, "agent", "AGENTS.md"), input.settings);
  const off = ["cratis", "codescene"].filter((id) => input.components?.[id] === false);
  if (off.length) {
    const stripped = stripSections(base.content, off);
    base.content = stripped.content;
    delete base.mtimeMs;
    input.notes?.push(...stripped.warnings);
  }
  const existing = existsSync30(live) && statSync21(live).isFile() ? readFileSync31(live) : void 0;
  const noMarkers = existing !== void 0 && !hasRoutingMarkers(existing);
  if (!input.overlay.routing) return { ...base, noMarkers };
  return { content: spliceRouting(base.content, input.overlay.routing, noMarkers ? void 0 : existing), mode: base.mode, noMarkers };
}
function registerJson(actions, path2, edit) {
  const pending2 = actions.find((a2) => a2.op === "install" && a2.path === path2);
  const content = pending2 && pending2.op === "install" ? pending2.content : existsSync30(path2) ? readFileSync31(path2) : void 0;
  if (!content) return;
  let data;
  try {
    data = JSON.parse(content.toString("utf8"));
  } catch (error) {
    throw new SetupError(`${path2}: ${error.message}`);
  }
  const before = structuredClone(data);
  const jsonOps = edit(data, Boolean(pending2));
  if (jsonOps.length === 0 && deepEqual(before, data)) return;
  const mode = pending2 && pending2.op === "install" ? pending2.mode : statSync21(path2).mode & 4095;
  const next = Buffer.from(`${JSON.stringify(data, null, 2)}
`);
  if (pending2 && pending2.op === "install") {
    pending2.content = next;
    if (jsonOps.length) actions.push({ op: "register", path: path2, content: next, mode, existed: false, jsonOps });
  } else {
    actions.push({ op: "register", path: path2, content: next, mode, existed: true, jsonOps });
  }
}
function addPackage(data, value, fresh3, ops, allow) {
  const list = Array.isArray(data.packages) ? data.packages : void 0;
  const has = list?.some((p) => packageSource(p) === packageSource(value)) ?? false;
  if (has && !fresh3 || !has && !allow) return;
  if (!has) data.packages = [...list ?? [], value];
  ops.push({ op: "array-add", key: "packages", value, keyCreated: !list });
}
function filterBrowserPackage(data, ops) {
  if (!Array.isArray(data.packages)) return;
  const list = data.packages;
  const at = list.findIndex((p) => packageSource(p) === BROWSER_PACKAGE.source);
  if (at === -1) return;
  const before = list[at];
  const entry2 = typeof before === "string" ? {} : before;
  if ("extensions" in entry2 || entry2.autoload === false) return;
  const after = { ...entry2, ...BROWSER_PACKAGE };
  list[at] = after;
  ops.push({ op: "array-replace", key: "packages", before, after });
}
function settingsEdit(web, activate, drop, piDir) {
  return (data, fresh3) => {
    if (web === false) {
      if (fresh3 && Array.isArray(data.packages)) data.packages = data.packages.filter((p) => !isWebPackage(p));
      for (const op of [...drop].reverse()) undo(data, op);
    }
    const ops = pinPackages(data, piDir, fresh3);
    addPackage(data, PACKAGE, false, ops, true);
    if (web === true) {
      if (!fresh3) filterBrowserPackage(data, ops);
      for (const p of WEB_PACKAGES) addPackage(data, p, fresh3, ops, fresh3 || activate);
    }
    return ops;
  };
}
function mcpEdit(codescene, activate, which) {
  return (data, fresh3) => {
    const servers = typeof data.mcpServers === "object" && data.mcpServers !== null && !Array.isArray(data.mcpServers) ? data.mcpServers : void 0;
    const has = Boolean(servers && "codescene" in servers);
    if (codescene !== true) {
      if (fresh3 && codescene === false && servers) delete servers.codescene;
      return [];
    }
    if (has && !fresh3 || !has && !fresh3 && !activate) return [];
    const stripped = { ...servers };
    delete stripped.codescene;
    const entry2 = { command: which("cs-mcp") ?? "cs-mcp", args: [], lifecycle: "lazy-keep-alive" };
    data.mcpServers = { ...stripped, codescene: entry2 };
    return [{ op: "set", key: "mcpServers", before: servers ? { present: true, value: stripped } : { present: false }, after: data.mcpServers }];
  };
}
function linkIfFree(actions, notes, path2, target, home) {
  if (!lstatExists(path2)) {
    actions.push({ op: "symlink", path: path2, target });
    return;
  }
  const link = lstatSync9(path2).isSymbolicLink() ? readlinkSync2(path2) : void 0;
  if (link === target) return;
  const shown = (p) => p.startsWith(`${home}/`) ? `~/${p.slice(home.length + 1)}` : p;
  notes?.push(`left ${shown(path2)}: ${link === void 0 ? "a file" : `a link to ${shown(link)}`}; pi-setup does not replace it`);
}
function buildPlan(input) {
  const { repoDir: repoDir2, home, settings: settings3, overlay } = input;
  const cratis = input.components?.cratis !== false;
  const web = input.components?.web !== false;
  const dropped = [...cratis ? [] : ["cratis-cli-guard"], ...web ? [] : ["pi-browser-use"]];
  const filter = cratis && web ? NO_FILTER : {
    skip: cratis ? () => false : isCratisFile,
    transform: (rel, content) => dropped.length && /(^|\/)agents\/[^/]+\.md$/.test(rel) ? dropExtensions(content, dropped) : content
  };
  const agent = join56(repoDir2, "agent");
  const piDir = join56(home, ".pi", "agent");
  const actions = [];
  userJsonAction(actions, piDir, settings3);
  for (const tree of TREES) {
    const useOverlay = tree === "agents" || tree === "workflows";
    putTree(actions, join56(agent, tree), join56(piDir, tree), settings3, useOverlay ? overlay.sources : void 0, useOverlay ? `${tree}/` : "", filter, `${tree}/`);
  }
  putTree(actions, join56(agent, "local-packages/pi-questions"), join56(piDir, "local-packages/pi-questions"), settings3);
  actions.push({ op: "chmod-x", path: join56(piDir, "local-packages/pi-questions/dist/cli.js") });
  const agentsPath = join56(piDir, "AGENTS.md");
  const { noMarkers, ...agentsDesired } = agentsMd(input, agentsPath);
  put(actions, agentsPath, agentsDesired);
  const last = actions[actions.length - 1];
  if (noMarkers && last.op === "install") last.noMarkers = true;
  putSource(actions, join56(agent, "AGENTS.subagent.md"), join56(piDir, "AGENTS.subagent.md"), settings3);
  for (const name of ONLY_IF_ABSENT) {
    if (!existsSync30(join56(piDir, name))) putSource(actions, join56(agent, name), join56(piDir, name), settings3);
  }
  registerJson(actions, join56(piDir, "settings.json"), settingsEdit(input.components?.web, Boolean(input.activate?.includes("web")), input.drop ?? [], piDir));
  registerJson(actions, join56(piDir, "mcp-adapter.json"), mcpEdit(input.components?.codescene, Boolean(input.activate?.includes("codescene")), input.which ?? (() => void 0)));
  const absent = [
    ["docker-guardian/pinned.example.txt", "docker-guardian/pinned.txt"],
    ["docker-guardian/local-tags.example.txt", "docker-guardian/local-tags.txt"],
    ["dev-doctor.example.json", "dev-doctor.json"],
    ["npm-package.json", "npm/package.json"]
  ];
  for (const [from, to] of absent) {
    if (!existsSync30(join56(piDir, to))) putSource(actions, join56(agent, from), join56(piDir, to), settings3);
  }
  for (const skill of listSkills(repoDir2)) {
    putTree(actions, join56(repoDir2, "skills", skill), join56(home, ".agents", "skills", skill), settings3);
  }
  const link = join56(piDir, "skills", "ai-work-lifecycle");
  if (!lstatExists(link)) actions.push({ op: "symlink", path: link, target: join56(home, ".agents", "skills", "ai-work-lifecycle") });
  putTree(actions, join56(repoDir2, "tools/ai-work-lifecycle"), join56(home, ".local/share/ai-work-lifecycle"), settings3);
  const bin = join56(repoDir2, "tools/bin/ai-work-lifecycle");
  putSource(actions, bin, join56(home, ".local/bin/ai-work-lifecycle"), settings3);
  if (input.components?.lanes === true) {
    const lanesDir = join56(home, ".local/share/pi-setup/lanes");
    const preapproveMcp = preapprovalDefault(join56(lanesDir, "templates")) || input.preapproveMcp === true;
    put(actions, join56(lanesDir, "defaults.json"), { content: Buffer.from(`${JSON.stringify({ launch: { preapproveMcp } }, null, 2)}
`), mode: 420 });
    putSource(actions, join56(repoDir2, "installer/dist/lanes.mjs"), join56(lanesDir, "lanes.mjs"), settings3);
    putTree(actions, join56(repoDir2, "installer/lanes/templates"), join56(lanesDir, "templates"), settings3);
    linkIfFree(actions, input.notes, join56(home, ".local/bin/lanes"), join56(lanesDir, "lanes.mjs"), home);
  }
  for (const { path: path2, target } of packageBinLinks(piDir, home)) {
    linkIfFree(actions, input.notes, path2, target, home);
  }
  return actions;
}
function listSkills(repoDir2) {
  const dir = join56(repoDir2, "skills");
  if (!existsSync30(dir)) return [];
  return readdirSync21(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
}
function lstatExists(path2) {
  try {
    lstatSync9(path2);
    return true;
  } catch {
    return false;
  }
}
var TREES, ONLY_IF_ABSENT, PACKAGE, NO_FILTER;
var init_plan = __esm({
  "src/plan.ts"() {
    init_settings();
    init_fsx();
    init_profiles();
    init_components();
    init_config();
    init_types();
    init_packages();
    TREES = ["agents", "extensions", "early-extensions", "lib", "workflows", "templates", "profiles", "loose-threads", "bin", "pi-phase", "lane-policy"];
    ONLY_IF_ABSENT = ["settings.json", "models.json", "subagents.json", "provider-fallback.json", "mcp-adapter.json", "efficiency.json", "context-budget.json"];
    PACKAGE = "./local-packages/pi-questions";
    NO_FILTER = { skip: () => false, transform: (_rel, content) => content };
  }
});

// src/doctor-checks.ts
import { existsSync as existsSync31, lstatSync as lstatSync10, readdirSync as readdirSync22, readFileSync as readFileSync32, readlinkSync as readlinkSync3 } from "node:fs";
import { basename as basename9, dirname as dirname15, join as join57, resolve as resolve14 } from "node:path";
function setupCmd(ctx) {
  if (ctx.which("pi-setup")) return "pi-setup";
  if (ctx.cwd === ctx.repoDir) return "./install.sh";
  const path2 = join57(ctx.repoDir, "install.sh");
  return path2.startsWith(`${ctx.home}/`) ? `~/${path2.slice(ctx.home.length + 1)}` : path2;
}
function readJson2(path2) {
  try {
    const value = JSON.parse(readFileSync32(path2, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : void 0;
  } catch {
    return void 0;
  }
}
function livePins(piDir, settings3) {
  const pins = /* @__PURE__ */ new Map();
  const dir = join57(piDir, "agents");
  if (existsSync31(dir)) for (const file of readdirSync22(dir).filter((f) => f.endsWith(".md"))) {
    const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text2(join57(dir, file)))?.[1] ?? "";
    const model = /^model:\s*(\S+)/m.exec(front)?.[1];
    if (!model) continue;
    const extensions = /^extensions:\s*([^\n]*(?:\n[ \t]+[^\n]*)*)/m.exec(front)?.[1] ?? "";
    const agents = pins.get(model) ?? [];
    agents.push({ name: basename9(file, ".md"), fallback: /\bprovider-fallback\b/.test(extensions) });
    pins.set(model, agents);
  }
  if (typeof settings3.defaultProvider === "string" && typeof settings3.defaultModel === "string") {
    const model = `${settings3.defaultProvider}/${settings3.defaultModel}`;
    pins.set(model, [...pins.get(model) ?? [], { name: "settings.json", fallback: true }]);
  }
  return [...pins].map(([model, agents]) => ({ model, agents }));
}
function state(ctx, facts) {
  const piDir = join57(ctx.home, ".pi", "agent");
  const s = { ctx, facts, piDir, setup: setupCmd(ctx), profile: text2(join57(piDir, "profiles/ACTIVE")), settings: readJson2(join57(piDir, "settings.json")) ?? {}, pins: [], missing: [], changed: [], modes: [] };
  try {
    s.manifest = readManifest(piDir);
    if (s.manifest) validateManifest(ctx.home, s.manifest);
  } catch (error) {
    s.manifest = void 0;
    s.manifestError = error.message;
  }
  s.pins = livePins(piDir, s.settings);
  for (const [rel, entry2] of Object.entries(s.manifest?.files ?? {})) {
    const path2 = fromHomeRel(ctx.home, rel);
    if (!present(path2)) s.missing.push(rel);
    else if (fileSha(path2) !== entry2.sha256) s.changed.push(rel);
    else if ((lstatSync10(path2).mode & 4095) !== entry2.mode) s.modes.push(rel);
  }
  for (const [rel, link] of Object.entries(s.manifest?.symlinks ?? {})) {
    const path2 = fromHomeRel(ctx.home, rel);
    try {
      if (!lstatSync10(path2).isSymbolicLink() || resolve14(dirname15(path2), readlinkSync3(path2)) !== symlinkTarget(ctx.home, link.target)) s.missing.push(rel);
    } catch {
      s.missing.push(rel);
    }
  }
  return s;
}
function firstInstall(s) {
  try {
    const settings3 = resolveSettings({ flagUser: "", flagRoot: "", saved: readJson2(join57(s.piDir, "user.json")) ?? {}, home: s.ctx.home, repoDir: s.ctx.repoDir, readOnly: true });
    const profiles = loadProfiles(s.ctx.repoDir);
    const profile3 = profiles.some((p) => p.name === s.profile) ? s.profile : chooseProfile(new Set(Object.keys(s.facts.providers).filter((p) => ready2(s, `${p}/`))), profiles).name;
    const actions = buildPlan({ repoDir: s.ctx.repoDir, home: s.ctx.home, settings: settings3, overlay: overlayFor(s.ctx.repoDir, profile3, settings3), which: s.ctx.which });
    const overwritten = actions.filter((a2) => a2.op === "install" && a2.existed && !a2.merge && !a2.noMarkers).map((a2) => homeRel(s.ctx.home, a2.path));
    return check("files", "warn", `no install manifest; first install would overwrite ${overwritten.length} differing files (using saved/default settings and ${profile3} profile)`, s.setup, overwritten);
  } catch (error) {
    return check("files", "warn", `no install manifest; cannot preview first-install overwrites: ${error.message}`, s.setup);
  }
}
function files(s) {
  if (!existsSync31(s.piDir)) return check("files", "fail", "not installed", s.setup);
  if (s.manifestError) return check("files", "fail", s.manifestError, s.setup);
  if (!s.manifest) return firstInstall(s);
  const moved = s.manifest.source.commit && s.facts.head && s.manifest.source.commit !== s.facts.head;
  let detail = `${s.missing.length} missing, ${s.changed.length} changed by you`;
  if (moved) detail += `; checkout is at ${s.facts.head.slice(0, 7)}, installed ${s.manifest.source.commit.slice(0, 7)}; the checkout moved since the install; this would also update`;
  const restorable = s.missing.length > 0 && s.facts.checkoutClean === true && Boolean(s.facts.head) && s.facts.head === s.manifest.source.commit;
  return { ...check("files", s.missing.length ? "fail" : moved ? "warn" : "ok", detail, s.missing.length && s.facts.checkoutClean === false ? "commit or stash local changes, then rerun" : s.setup, s.missing.length ? s.missing : s.changed), ...restorable ? { fixable: "restore" } : {} };
}
function pending(s) {
  const paths = [.../* @__PURE__ */ new Set([...Object.values(s.manifest?.files ?? {}).flatMap((e) => e.pending ? [e.pending.path] : []), ...Object.keys(s.manifest?.pendingNew ?? {})])].filter((p) => existsSync31(fromHomeRel(s.ctx.home, p)));
  const first = paths[0] && fromHomeRel(s.ctx.home, paths[0]);
  return check("pending", paths.length ? "warn" : "ok", `${paths.length} pending .pi-setup-new files`, first ? `diff ${first.replace(/\.pi-setup-new$/, "")} ${first}` : void 0, paths);
}
function modes(s) {
  return { ...check("modes", s.modes.length ? "warn" : "skip", `${s.modes.length} unchanged files have mode drift`, `${s.setup} doctor --fix`, s.modes), ...s.modes.length ? { fixable: "chmod" } : {} };
}
function npm(s) {
  const pkg = readJson2(join57(s.piDir, "npm/package.json"));
  const deps = pkg?.dependencies && typeof pkg.dependencies === "object" ? Object.keys(pkg.dependencies) : [];
  const installed = (name) => existsSync31(join57(s.piDir, "npm/node_modules", name, "package.json"));
  const missing = deps.filter((n3) => !installed(n3));
  const result3 = [{ ...check("npm", missing.length ? "fail" : "ok", missing.length ? `${missing.length} missing dependencies` : "dependencies present", "(cd ~/.pi/agent/npm && npm install --legacy-peer-deps)", missing), ...missing.length ? { fixable: "npm" } : {} }];
  for (const spec of packages(s)) {
    if (spec.startsWith("npm:")) {
      const finding = npmPackageCheck(spec, s.piDir);
      if (finding) result3.push(finding);
    } else if (spec.startsWith(".") && !existsSync31(resolve14(s.piDir, spec))) result3.push(check(`package:${spec}`, "warn", "local package is missing", `edit ~/.pi/agent/settings.json`));
  }
  return result3;
}
function profile(s) {
  if (!s.profile) return check("profile", "warn", "no ACTIVE profile", `${s.setup} --profile auto`);
  const meta = loadProfiles(s.ctx.repoDir).find((p) => p.name === s.profile);
  if (!meta) return check("profile", "warn", `unknown profile ${s.profile}`, `${s.setup} --profile auto`);
  const missing = meta.requires.filter((p) => s.facts.providers[p]?.status === "not_ready");
  if (missing.length) return check("profile", "fail", `${s.profile}: ${missing.map((p) => PROVIDER_LABELS[p] ?? p).join(", ")} has no login`, `run \`pi\`, type /login and choose ${PROVIDER_LABELS[missing[0]] ?? missing[0]}`);
  const unknown = meta.requires.filter((p) => s.facts.providers[p]?.status !== "ready");
  if (unknown.length) return check("profile", "warn", `${unknown.map((p) => PROVIDER_LABELS[p] ?? p).join(", ")}: could not check (pi auth check timed out)`, `${s.setup} doctor`);
  return check("profile", "ok", `${s.profile}; ready: ${Object.keys(s.facts.providers).filter((p) => ready2(s, `${p}/`)).map((p) => PROVIDER_LABELS[p] ?? p).join(", ")}`);
}
function providers(s) {
  return Object.entries(s.facts.providers).filter(([, provider]) => provider.status === "unknown").map(([id]) => check(`provider:${id}`, "warn", `${PROVIDER_LABELS[id] ?? id}: could not determine`, `${s.setup} doctor`));
}
function models(s) {
  if (!s.facts.catalog?.size) {
    if (s.facts.summary || !Object.values(s.facts.providers).some((p) => p.status === "ready")) return check("models", "skip", "catalog not checked");
    return check("models", "fail", "pi lists no models", "pi update");
  }
  const missing = s.pins.filter((p) => ready2(s, p.model) && !s.facts.catalog.has(p.model)).map((p) => p.model);
  return check("models", missing.length ? "fail" : "ok", missing.length ? "pins missing from catalog" : "available pins are in the catalog", "pi update", missing);
}
function fallback(s) {
  const config = readJson2(join57(s.piDir, "provider-fallback.json")) ?? {};
  const pairs = Array.isArray(config.pairs) ? config.pairs.filter((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === "string")) : [];
  const chains = config.chains && typeof config.chains === "object" ? config.chains : {};
  const targets = (pin) => Array.isArray(chains[pin]) ? chains[pin].filter((v) => typeof v === "string") : pairs.filter((p) => p.includes(pin)).map((p) => p[0] === pin ? p[1] : p[0]);
  const available2 = (pin) => ready2(s, pin) && (!s.facts.catalog?.size || s.facts.catalog.has(pin));
  const result3 = [];
  for (const pin of s.pins.filter((p) => providerStatus(s, p.model) === "not_ready")) {
    const target = targets(pin.model).find(available2);
    const safe = config.enabled === true && target && pin.agents.every((a2) => a2.fallback);
    const label = PROVIDER_LABELS[pin.model.split("/")[0]] ?? pin.model.split("/")[0];
    const choice = chooseProfile(new Set(Object.keys(s.facts.providers).filter((p) => ready2(s, `${p}/`))), loadProfiles(s.ctx.repoDir));
    result3.push(check(`fallback:${pin.model}`, safe ? "warn" : "fail", `${pin.agents.map((a2) => a2.name).join(", ")} pin ${pin.model} but ${label} has no login: subagents may run on the parent model or fail before fallback switches${target ? ` to ${target}` : "; no ready target"}${!safe ? " (fallback unavailable)" : ""}`, `run \`pi\`, type /login and choose ${label}; or \`${s.setup} --profile auto\` (would pick ${choice.name})`));
  }
  const sources = /* @__PURE__ */ new Set([...Object.keys(chains), ...pairs.flat()]);
  const unavailable = [...sources].filter((p) => ready2(s, p) && !targets(p).some(available2));
  if (config.enabled === true && unavailable.length) result3.push(check("fallback-targets", "warn", "fallback sources have no ready target", "edit ~/.pi/agent/provider-fallback.json", unavailable));
  if (!result3.length) result3.push(check("fallback", "ok", "fallback targets ready"));
  return result3;
}
function guards(s) {
  const path2 = join57(s.piDir, "guards.json");
  const config = readJson2(path2);
  let detail = "all on";
  if (existsSync31(path2)) {
    const off = config?.off;
    if (!off || typeof off !== "object" || Array.isArray(off) || Object.values(off).some((v) => typeof v !== "boolean")) return check("guards", "warn", "invalid guards.json shape", "/guards in pi (guards default to on)");
    const names = Object.entries(off).filter(([, v]) => v).map(([n3]) => n3);
    if (names.length) detail = `on, except ${names.join(", ")} (persisted off)`;
  }
  if (s.ctx.env.PI_GUARDS_OFF) detail += `; PI_GUARDS_OFF=${s.ctx.env.PI_GUARDS_OFF}`;
  return check("guards", "ok", detail);
}
function path(s) {
  const missing = missingBinDirs(s.ctx);
  const result3 = [check("path", missing.length ? "warn" : "ok", missing.length ? `${missing.map((p) => `~/${p}`).join(", ")} not on PATH` : "~/.local/bin and ~/.pi/agent/bin are on PATH", pathFixCommand(s.ctx))];
  for (const [pkg, cmd] of PACKAGE_BINS) {
    if (!packages(s).some((p) => p.includes(pkg))) continue;
    const target = `~/.pi/agent/npm/node_modules/@woksin/${pkg}/bin/${cmd}`;
    const fix = existsSync31(join57(s.ctx.home, target.slice(2))) ? `ln -s ${target} ~/.local/bin/${cmd}` : `https://github.com/woksin/${pkg}#readme`;
    const link = join57(s.ctx.home, ".local/bin", cmd);
    if (s.ctx.which(cmd)) result3.push(check(`path:${cmd}`, "ok", `${cmd} found`, fix));
    else if (present(link) && missing.includes(".local/bin")) result3.push(check(`path:${cmd}`, "warn", `${cmd} is installed at ~/.local/bin/${cmd}, but ~/.local/bin is not on PATH`, `${pathFixCommand(s.ctx)} (or reinstall with --edit-shell-profile)`));
    else result3.push(check(`path:${cmd}`, "warn", `${cmd} is missing`, fix));
  }
  return result3;
}
function prerequisites(s) {
  const required = ["git", "gh", "jq", "rg", "fd", "python3", "npm", "pi", "node"];
  const optional = {
    gitleaks: "secret-sweep cannot scan without it; https://github.com/gitleaks/gitleaks#installing",
    rtk: "optional output compression unavailable; https://github.com/rtk-ai/rtk#installation",
    docker: "Docker tooling and docker-guardian require Docker Desktop/Engine",
    tmux: "optional lanes terminal backend unavailable; macOS Terminal remains an alternative"
  };
  const tools = [...required, ...Object.keys(optional)];
  return tools.map((tool) => {
    const found = s.ctx.which(tool);
    const fix = installCommand(s.ctx, tool);
    const isRequired2 = required.includes(tool);
    const fixHint = isRequired2 || tool === "gitleaks" || tool === "tmux" ? fix : optional[tool];
    const base = check(`tool:${tool}`, found ? "ok" : isRequired2 ? "fail" : "warn", found ? `${tool} is on PATH` : `${tool} is missing`, found ? void 0 : fixHint);
    return !found && isRequired2 ? { ...base, fixable: "prereq" } : base;
  });
}
function localChecks(ctx, facts) {
  const s = state(ctx, facts);
  return { checks: [files(s), pending(s), modes(s), ...npm(s), profile(s), ...providers(s), models(s), ...fallback(s), guards(s), ...prerequisites(s), ...path(s)], manifest: s.manifest, profile: s.profile, modePaths: s.modes };
}
var text2, present, providerStatus, ready2, check, packages;
var init_doctor_checks = __esm({
  "src/doctor-checks.ts"() {
    init_packages();
    init_prereqs();
    init_shell_path();
    init_manifest();
    init_profiles();
    init_plan();
    init_settings();
    init_manifest();
    init_types();
    text2 = (path2) => {
      try {
        return readFileSync32(path2, "utf8").trim();
      } catch {
        return "";
      }
    };
    present = (path2) => {
      try {
        lstatSync10(path2);
        return true;
      } catch {
        return false;
      }
    };
    providerStatus = (s, model) => s.facts.providers[model.split("/")[0]]?.status;
    ready2 = (s, model) => providerStatus(s, model) === "ready";
    check = (id, status2, detail, fix, items) => ({ id, title: id, status: status2, detail, ...fix ? { fix } : {}, ...items?.length ? { items } : {} });
    packages = (s) => Array.isArray(s.settings.packages) ? s.settings.packages.map(packageSource).filter(Boolean) : [];
  }
});

// src/detect.ts
import { existsSync as existsSync32 } from "node:fs";
import { join as join58 } from "node:path";
function parseAuthStatus(text4) {
  const match = /Logged in to (\S+) account (\S+)/.exec(text4);
  return match ? { host: match[1], login: match[2] } : {};
}
function parseProviderCheck(stdout2) {
  try {
    const data = JSON.parse(stdout2);
    if (data.status === "ready" || data.status === "not_ready") {
      return {
        status: data.status,
        authType: typeof data.authType === "string" ? data.authType : void 0,
        reason: typeof data.reason === "string" ? data.reason : void 0
      };
    }
  } catch {
  }
  return { status: "unknown" };
}
function parseModelTable(stdout2) {
  const lines2 = stdout2.split("\n");
  const header2 = lines2.findIndex((l2) => /^\s*provider\s+model\b/i.test(l2));
  if (header2 < 0) return null;
  const ids = /* @__PURE__ */ new Set();
  for (const line of lines2.slice(header2 + 1)) {
    const [provider, model] = line.trim().split(/\s+/);
    if (provider && model) ids.add(`${provider}/${model}`);
  }
  return ids.size ? ids : null;
}
async function probeTool(ctx, name, probeVersion = true) {
  const path2 = ctx.which(name);
  if (!path2) return { name };
  if (!probeVersion) return { name, path: path2 };
  const result3 = await ctx.run(name, ["--version"], { timeoutMs: name === "pi" ? PI_MS : SHORT_MS });
  const first = result3.stdout.trim().split("\n")[0] || result3.stderr.trim().split("\n")[0];
  return { name, path: path2, version: result3.timedOut || !first ? void 0 : first };
}
async function lines(ctx, args) {
  const result3 = await ctx.run("gh", args, { timeoutMs: SHORT_MS });
  if (result3.code !== 0) return void 0;
  return result3.stdout.split("\n").map((l2) => l2.trim()).filter(Boolean);
}
async function probeGithub(ctx, request2) {
  const state2 = { orgs: [] };
  if (!ctx.which("gh") || !(request2.needLogin || request2.wantGithubDetails || request2.needScan)) return state2;
  const status2 = request2.wantGithubDetails ? ctx.run("gh", ["auth", "status"], { timeoutMs: SHORT_MS }) : Promise.resolve(void 0);
  const user = request2.needLogin || request2.wantGithubDetails ? lines(ctx, ["api", "user", "--jq", ".login"]) : void 0;
  const orgs = request2.needScan && request2.needLogin || request2.wantGithubDetails ? lines(ctx, ["api", "user/orgs", "--jq", ".[].login"]) : void 0;
  const parsed = parseAuthStatus(`${(await status2)?.stdout ?? ""}
${(await status2)?.stderr ?? ""}`);
  state2.host = parsed.host;
  state2.login = (await user)?.[0] ?? parsed.login;
  state2.orgs = await orgs ?? [];
  return state2;
}
async function probeProvider(ctx, id) {
  const result3 = await ctx.run("pi", ["auth", "check", "--provider", id, "--no-refresh", "--json"], { timeoutMs: PI_MS });
  return result3.timedOut ? { status: "unknown" } : parseProviderCheck(result3.stdout);
}
async function listModels(ctx) {
  const result3 = await ctx.run("pi", ["--offline", "--list-models"], { timeoutMs: PI_MS });
  const text4 = `${result3.stdout}
${result3.stderr}`;
  const catalog = result3.timedOut ? null : /No models available/i.test(text4) ? /* @__PURE__ */ new Set() : parseModelTable(result3.stdout);
  return { catalog, code: result3.code, timedOut: result3.timedOut, stderr: result3.stderr.split("\n").slice(0, 3).join("\n") };
}
async function probeCatalog(ctx) {
  return (await listModels(ctx)).catalog;
}
async function detect(ctx, request2) {
  const piPresent = Boolean(ctx.which("pi"));
  const providers2 = {};
  const probePi = request2.probePi && piPresent;
  const versionProbes = { pi: request2.probePi, dotnet: request2.probeDotnetVersion };
  const [tools, github, states, catalog] = await Promise.all([
    Promise.all(TOOLS2.map((t2) => probeTool(ctx, t2, versionProbes[t2]))),
    probeGithub(ctx, request2),
    Promise.all(PROVIDER_IDS.map((id) => probePi ? probeProvider(ctx, id) : Promise.resolve({ status: "unknown" }))),
    probePi ? probeCatalog(ctx) : Promise.resolve(null)
  ]);
  PROVIDER_IDS.forEach((id, i2) => {
    providers2[id] = states[i2];
  });
  const warnings = [];
  if (probePi && catalog?.size === 0) warnings.push("pi reports no models yet; pinned models were not checked.");
  const candidates = request2.needScan ? scanRoots(await candidateRoots(ctx), [request2.login ?? github.login ?? "", ...github.orgs], {
    now: () => ctx.now().getTime()
  }) : [];
  return {
    os: ctx.platform,
    tools: [...tools, { name: "node", path: process.execPath, version: ctx.nodeVersion }],
    github,
    providers: providers2,
    hints: {
      codexAuthFile: existsSync32(join58(ctx.home, ".codex", "auth.json")),
      claudeDir: existsSync32(join58(ctx.home, ".claude"))
    },
    catalog,
    candidates,
    warnings
  };
}
function readyProviders(detection) {
  return new Set(Object.entries(detection.providers).filter(([, s]) => s.status === "ready").map(([id]) => id));
}
function toolPath(detection, name) {
  return detection.tools.find((t2) => t2.name === name)?.path;
}
var TOOLS2, SHORT_MS, PI_MS;
var init_detect = __esm({
  "src/detect.ts"() {
    init_repos_scan();
    init_types();
    TOOLS2 = ["pi", "python3", "jq", "git", "gh", "docker", "dotnet", "rsync", "npm"];
    SHORT_MS = 3e3;
    PI_MS = 8e3;
  }
});

// src/update.ts
import { existsSync as existsSync33 } from "node:fs";
import { join as join59 } from "node:path";
function compareTags(a2, b) {
  const x = a2.slice(1).split(".").map(Number);
  const y2 = b.slice(1).split(".").map(Number);
  for (let i2 = 0; i2 < Math.max(x.length, y2.length); i2++) {
    const d = (x[i2] ?? 0) - (y2[i2] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
function latestTag(tags) {
  return tags.filter((t2) => TAG.test(t2)).sort(compareTags).at(-1);
}
async function git2(ctx, args, timeoutMs = 3e4) {
  const r2 = await ctx.run("git", ["-C", ctx.repoDir, ...args], { timeoutMs });
  return { ok: r2.code === 0, out: r2.stdout.trim(), err: (r2.stderr || r2.stdout).trim() };
}
async function remoteTags(ctx, timeoutMs = 3e4) {
  const r2 = await git2(ctx, ["ls-remote", "--tags", "--refs", "origin", "v*"], timeoutMs);
  if (!r2.ok) throw new SetupError(`git ls-remote failed: ${r2.err}`);
  return r2.out.split("\n").map((l2) => l2.split("	refs/tags/")[1]).filter((t2) => Boolean(t2));
}
async function pickTarget(ctx, options) {
  if (options.dryRun) {
    if (options.ref) return options.ref;
    const tag = latestTag(await remoteTags(ctx));
    if (!tag) throw new SetupError("no v* release tags found on origin");
    return tag;
  }
  const fetched = await git2(ctx, ["fetch", "--tags", "--quiet", "origin"], 6e4);
  if (!fetched.ok) throw new SetupError(`git fetch failed: ${fetched.err}`);
  let target = options.ref;
  if (!target) {
    const listed = await git2(ctx, ["tag", "--list", "v*"]);
    target = latestTag(listed.out.split("\n").filter(Boolean)) ?? "";
    if (!target) throw new SetupError("no v* release tags found");
  }
  if (!(await git2(ctx, ["rev-parse", "--verify", "--quiet", `${target}^{commit}`])).ok) {
    throw new SetupError(`unknown ref '${target}'`);
  }
  return target;
}
async function releaseNotes(ctx, tag) {
  if (!TAG.test(tag) || !ctx.which("gh")) return;
  const r2 = await ctx.run("gh", ["release", "view", tag, "--json", "name,body", "--jq", '.name + "\n\n" + .body'], { cwd: ctx.repoDir, timeoutMs: 15e3 });
  if (r2.code === 0 && r2.stdout.trim()) ctx.out(r2.stdout.trim());
}
async function runUpdate(ctx, options, prompter) {
  if (!existsSync33(join59(ctx.repoDir, ".git"))) throw new SetupError("update needs a git checkout of pi-setup");
  const status2 = await git2(ctx, ["status", "--porcelain"]);
  if (!status2.ok) throw new SetupError(`git status failed: ${status2.err}`);
  if (status2.out) throw new SetupError("checkout has local changes; commit or stash them first");
  const target = await pickTarget(ctx, options);
  const current = (await git2(ctx, ["describe", "--tags", "--always"])).out || "unknown";
  ctx.out(`pi-setup: ${current} \u2192 ${target}`);
  await releaseNotes(ctx, target);
  if (options.dryRun) {
    ctx.out(`would check out ${target} and run install`);
    return 0;
  }
  if (prompter) {
    const answer = await prompter.confirm({ message: `Check out ${target} and install?`, initial: true });
    if (prompter.isCancel(answer) || answer !== true) {
      ctx.err("Cancelled; nothing changed.");
      return 1;
    }
  }
  const checkout = await git2(ctx, ["-c", "advice.detachedHead=false", "checkout", "--quiet", "--detach", target], 6e4);
  if (!checkout.ok) throw new SetupError(`git checkout ${target} failed: ${checkout.err}`);
  ctx.out(`checkout is detached at ${target}; \`git switch main\` to go back`);
  const args = [join59(ctx.repoDir, "installer", "dist", "pi-setup.mjs"), "install"];
  if (options.yes || !prompter) args.push("--yes");
  if (options.skipNpm) args.push("--skip-npm");
  const result3 = await ctx.run(ctx.nodePath ?? process.execPath, args, { inherit: true });
  return result3.code ?? 1;
}
var TAG;
var init_update = __esm({
  "src/update.ts"() {
    init_types();
    TAG = /^v\d+(\.\d+)*$/;
  }
});

// src/doctor-probes.ts
import { existsSync as existsSync34, readdirSync as readdirSync23, readFileSync as readFileSync33, writeFileSync as writeFileSync12 } from "node:fs";
import { join as join60 } from "node:path";
function pythonVersionCheck(ctx, version3) {
  const match = /^Python (\d+)\.(\d+)\b/.exec(version3 ?? "");
  const supported = match && (Number(match[1]) > 3 || Number(match[1]) === 3 && Number(match[2]) >= 9);
  return result2("python", supported ? "ok" : "warn", `${version3 || "Python version unknown"}; pi-phase requires Python >=3.9 on macOS/Linux`, installCommand(ctx, "python3"));
}
async function python(ctx) {
  if (!ctx.which("python3")) return pythonVersionCheck(ctx);
  const r2 = await ctx.run("python3", ["--version"], { timeoutMs: 3e3 });
  return pythonVersionCheck(ctx, r2.code === 0 && !r2.timedOut ? r2.stdout.trim() || r2.stderr.trim() : void 0);
}
function plists(ctx) {
  const dir = join60(ctx.home, "Library/LaunchAgents");
  if (ctx.platform !== "darwin" || !existsSync34(dir)) return [];
  return readdirSync23(dir).filter((f) => f.endsWith(".plist")).flatMap((file) => {
    const label = /<key>Label<\/key>\s*<string>([^<]+)<\/string>/.exec(readFileSync33(join60(dir, file), "utf8"))?.[1];
    return label && /\.(docker-guardian|pi-cleanup)$/.test(label) ? [{ file, label }] : [];
  });
}
async function disk(ctx) {
  const unknown = () => [result2("disk", "warn", "disk not checked", "df -h ~")];
  const script = join60(ctx.home, ".pi/agent/bin/dev-doctor");
  if (!existsSync34(script)) return unknown();
  const r2 = await ctx.run("python3", [script, "--only", "disk", "--json"], { timeoutMs: 6e3, env: { PYTHONDONTWRITEBYTECODE: "1" } });
  if (r2.timedOut || r2.code !== 0) return unknown();
  try {
    const findings = JSON.parse(r2.stdout);
    if (!Array.isArray(findings)) return unknown();
    const checks2 = findings.filter((f) => f?.id === "disk").map((f) => {
      if (typeof f.evidence !== "string" || f.evidence.startsWith("Skipped:") || !["info", "warn", "high"].includes(f.severity)) return unknown()[0];
      return result2("disk", f.severity === "high" ? "fail" : f.severity === "warn" ? "warn" : "ok", f.evidence, typeof f.suggest === "string" ? f.suggest : "df -h ~");
    });
    return checks2.length ? checks2 : unknown();
  } catch {
    return unknown();
  }
}
async function update(ctx, manifest) {
  const skip = (reason) => result2("update", "ok", `update check skipped (${reason})`);
  if (!existsSync34(join60(ctx.repoDir, ".git"))) return skip("not a git checkout");
  const path2 = join60(ctx.home, ".pi/agent/.pi-setup/update-check.json");
  const cache = readJson2(path2);
  const age2 = ctx.now().getTime() - Date.parse(String(cache?.checkedAt));
  let latest;
  if (age2 >= 0 && age2 < 864e5 && typeof cache?.latest === "string") latest = latestTag([cache.latest]);
  if (!latest) {
    if (ctx.env.PI_OFFLINE) return skip("offline");
    try {
      latest = latestTag(await remoteTags(ctx, 5e3));
      if (!latest) return skip("no release tags");
      if (existsSync34(join60(ctx.home, ".pi/agent/.pi-setup"))) writeFileSync12(path2, `${JSON.stringify({ checkedAt: ctx.now().toISOString(), latest })}
`);
    } catch {
      return skip("remote unavailable");
    }
  }
  let current = manifest?.source.release;
  if (!current) {
    const r2 = await ctx.run("git", ["-C", ctx.repoDir, "describe", "--tags", "--abbrev=0"], { timeoutMs: 3e3 });
    if (r2.code !== 0 || r2.timedOut) return skip("installed release unknown");
    current = r2.stdout.trim();
  }
  if (!latestTag([current])) return skip("installed release unknown");
  return result2("update", compareTags(latest, current) > 0 ? "warn" : "ok", compareTags(latest, current) > 0 ? `${latest} available (installed ${current})` : `up to date (${current})`, `${setupCmd(ctx)} update`);
}
async function gatherFacts(baseCtx, manifest) {
  const ctx = { ...baseCtx, run: (cmd, args, options) => baseCtx.run(cmd, cmd === "git" ? ["--no-optional-locks", ...args] : args, options) };
  const hasPi = Boolean(ctx.which("pi"));
  const recorded = new Set(Object.values(manifest?.components ?? {}).flatMap((c2) => c2.service?.kind === "launchd" ? [c2.service.label] : []));
  const all = plists(ctx);
  const agents = all.filter((p) => !recorded.has(p.label));
  const guardian = all.some((p) => p.label.endsWith(".docker-guardian")) || manifest?.components?.["docker-guardian"]?.on === true;
  const [providers2, models2, version3, gh, head, checkout, disks, launchd, docker, updates, pythonCheck] = await Promise.all([
    Promise.all(PROVIDER_IDS.map((id) => hasPi ? probeProvider(ctx, id).catch(() => ({ status: "unknown" })) : Promise.resolve({ status: "unknown" }))),
    hasPi ? listModels(ctx) : Promise.resolve({ catalog: null, code: null, stderr: "", timedOut: false }),
    hasPi ? ctx.run("pi", ["--version"], { timeoutMs: 8e3 }) : Promise.resolve(skippedRun),
    ctx.which("gh") ? ctx.run("gh", ["auth", "status"], { timeoutMs: 3e3 }) : Promise.resolve(skippedRun),
    ctx.run("git", ["-C", ctx.repoDir, "rev-parse", "HEAD"], { timeoutMs: 3e3 }),
    ctx.run("git", ["-C", ctx.repoDir, "status", "--porcelain"], { timeoutMs: 3e3 }),
    disk(ctx),
    Promise.all(agents.map(async (p) => {
      const r2 = await ctx.run("launchctl", ["list", p.label], { timeoutMs: 3e3 });
      return result2(`launchd:${p.label}`, r2.code === 0 && !r2.timedOut ? "ok" : "warn", `${p.label}: ${r2.code === 0 && !r2.timedOut ? "loaded" : "not loaded"}`, `launchctl load -w ~/Library/LaunchAgents/${p.file}`);
    })),
    guardian ? ctx.run("docker", ["info", "--format", "{{.ServerVersion}}"], { timeoutMs: 5e3 }) : Promise.resolve(void 0),
    update(ctx, manifest),
    python(ctx)
  ]);
  let pi;
  if (!hasPi) pi = { ...result2("pi", "fail", "not on PATH", installCommand(ctx, "pi")), fixable: "prereq" };
  else if (models2.timedOut || version3.timedOut) pi = result2("pi", "warn", "timed out", `${setupCmd(ctx)} doctor`);
  else if (models2.code !== 0 || version3.code !== 0) pi = result2("pi", "fail", models2.stderr.split("\n")[0] || version3.stderr.split("\n")[0] || "pi did not load", "run `pi` and read the startup errors");
  else pi = result2("pi", "ok", `pi ${version3.stdout.trim().split("\n")[0]}`);
  const github = parseAuthStatus(`${gh.stdout}
${gh.stderr}`);
  const ghCheck = !ctx.which("gh") ? { ...result2("gh", "warn", "not on PATH", installCommand(ctx, "gh")), fixable: "prereq" } : !github.host ? result2("gh", "warn", "not logged in", "gh auth login") : result2("gh", "ok", `${github.login}@${github.host}`);
  return {
    facts: { providers: Object.fromEntries(PROVIDER_IDS.map((id, i2) => [id, providers2[i2]])), catalog: models2.catalog, head: head.code === 0 && !head.timedOut ? head.stdout.trim() : void 0, checkoutClean: checkout.code === 0 && !checkout.timedOut ? !checkout.stdout.trim() : void 0, github: { ...github, orgs: [] }, summary: false },
    checks: [pi, ghCheck, pythonCheck, ...disks, ...launchd.length ? launchd : [result2("launchd", "skip", "no managed launch agents")], docker ? result2("docker", docker.code === 0 && !docker.timedOut ? "ok" : "warn", docker.code === 0 && !docker.timedOut ? docker.stdout.trim() : "not reachable", ctx.platform === "darwin" ? "open -a Docker" : "systemctl --user start docker") : result2("docker", "skip", "no docker guardian"), updates]
  };
}
var result2, skippedRun;
var init_doctor_probes = __esm({
  "src/doctor-probes.ts"() {
    init_detect();
    init_prereqs();
    init_doctor_checks();
    init_update();
    init_types();
    result2 = (id, status2, detail, fix) => ({ id, title: id, status: status2, detail, ...fix ? { fix } : {} });
    skippedRun = { code: null, stdout: "", stderr: "", timedOut: false };
  }
});

// src/pi-chunks.ts
import { constants as constants4, copyFileSync as copyFileSync5, mkdtempSync, readdirSync as readdirSync24, realpathSync as realpathSync5, rmSync as rmSync3, statSync as statSync22, utimesSync as utimesSync4 } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute as isAbsolute7, join as join61, relative as relative10, sep as sep3 } from "node:path";
function chunkDir(prefix, packagePath) {
  const pkg = realpathSync5(packagePath);
  if (!inside(prefix, pkg)) throw new Error("pi package resolves outside the npm global prefix");
  const chunks = realpathSync5(join61(pkg, "dist/bundle/chunks"));
  if (!inside(pkg, chunks)) throw new Error("pi chunks resolve outside the pi package");
  return chunks;
}
async function npmGlobalModules(ctx, prefix) {
  const result3 = await ctx.run("npm", ["root", "-g", "--prefix", prefix], { timeoutMs: 8e3 });
  const modules = result3.stdout.trim();
  if (result3.code !== 0 || result3.timedOut || !isAbsolute7(modules)) throw new Error("could not resolve npm's global package directory");
  return modules;
}
async function locateOldChunks(ctx, prefix) {
  if (!isAbsolute7(prefix)) throw new Error("npm global prefix is not absolute");
  try {
    const resolvedPrefix = realpathSync5(prefix);
    const packagePath = join61(await npmGlobalModules(ctx, prefix), PI_PACKAGE);
    return { resolvedPrefix, packagePath, dir: chunkDir(resolvedPrefix, packagePath) };
  } catch (error) {
    if (errorCode2(error) !== "ENOENT") throw error;
    return void 0;
  }
}
function snapshotChunks(dir, temp) {
  const files2 = [];
  for (const entry2 of readdirSync24(dir, { withFileTypes: true })) {
    if (!entry2.isFile() || !entry2.name.endsWith(".js")) continue;
    const source = join61(dir, entry2.name);
    const { mtimeMs } = statSync22(source);
    copyFileSync5(source, join61(temp, entry2.name));
    files2.push({ name: entry2.name, mtimeMs });
  }
  return files2;
}
function warn(ctx, action, error) {
  const message = `warning: could not ${action} pi bundle chunks: ${error instanceof Error ? error.message : String(error)}`;
  ctx.err(message);
  appendLog(ctx, `${message}
`);
}
function restoreChunks(ctx, dir, temp, files2) {
  const cutoff = ctx.now().getTime() - MAX_AGE_MS;
  let preserved = 0;
  try {
    for (const { name, mtimeMs } of files2) {
      if (mtimeMs < cutoff) continue;
      const dest = join61(dir, name);
      try {
        copyFileSync5(join61(temp, name), dest, constants4.COPYFILE_EXCL);
      } catch (error) {
        if (errorCode2(error) === "EEXIST") continue;
        throw error;
      }
      preserved++;
      utimesSync4(dest, mtimeMs / 1e3, mtimeMs / 1e3);
    }
  } finally {
    appendLog(ctx, `[pi-chunks preserved=${preserved}]
`);
  }
}
function removeSnapshot(ctx, temp) {
  try {
    rmSync3(temp, { recursive: true, force: true });
  } catch (error) {
    warn(ctx, "remove the snapshot of", error);
  }
}
async function takeSnapshot(ctx, prefix) {
  let temp;
  try {
    const old = await locateOldChunks(ctx, prefix);
    if (!old) return void 0;
    temp = mkdtempSync(join61(tmpdir(), "pi-setup-chunks-"));
    return { ...old, temp, files: snapshotChunks(old.dir, temp) };
  } catch (error) {
    warn(ctx, "snapshot", error);
    if (temp) removeSnapshot(ctx, temp);
    return void 0;
  }
}
async function installWithPiChunks(ctx, prefix, install) {
  const old = await takeSnapshot(ctx, prefix);
  if (!old) return install();
  try {
    const result3 = await install();
    if (result3.code === 0 && !result3.timedOut) {
      try {
        restoreChunks(ctx, chunkDir(old.resolvedPrefix, old.packagePath), old.temp, old.files);
      } catch (error) {
        warn(ctx, "restore", error);
      }
    }
    return result3;
  } finally {
    removeSnapshot(ctx, old.temp);
  }
}
var MAX_AGE_MS, errorCode2, inside;
var init_pi_chunks = __esm({
  "src/pi-chunks.ts"() {
    init_install_log();
    init_prereqs();
    MAX_AGE_MS = 30 * 24 * 60 * 60 * 1e3;
    errorCode2 = (error) => error?.code;
    inside = (parent, child) => {
      const rel = relative10(parent, child);
      return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep3}`) && !isAbsolute7(rel);
    };
  }
});

// src/prereqs-run.ts
import { mkdirSync as mkdirSync20, readFileSync as readFileSync34, rmSync as rmSync4, writeFileSync as writeFileSync13 } from "node:fs";
import { dirname as dirname16, join as join62 } from "node:path";
function consentFor(options, interactive, fresh3) {
  if (options.skipNpm || options.installPrereqs === false) return "no";
  if (options.installPrereqs === true) return "yes";
  if (interactive) return "ask";
  return options.yes && fresh3 ? "yes" : "no";
}
function record2(ctx, failed) {
  try {
    if (!failed) {
      rmSync4(statePath(ctx), { force: true });
      return;
    }
    mkdirSync20(dirname16(statePath(ctx)), { recursive: true });
    writeFileSync13(statePath(ctx), JSON.stringify({ ...failed, at: ctx.now().toISOString() }));
  } catch {
  }
}
function previousStop(ctx) {
  try {
    const s = JSON.parse(readFileSync34(statePath(ctx), "utf8"));
    return s.label;
  } catch {
    return void 0;
  }
}
function osName(ctx) {
  return ctx.platform === "darwin" ? "macOS" : ctx.platform === "linux" ? "Linux" : ctx.platform;
}
function firstScreen(ctx, tools, missing, steps, piVersion) {
  const manager = packageManager(ctx);
  const present2 = tools.filter((t2) => !missing.includes(t2));
  return [
    `Found: ${osName(ctx)}${manager ? ` with ${manager === "apt" ? "apt" : manager}` : ""}, ${piVersion}`,
    ...present2.length ? [`Already installed: ${present2.join(", ")}`] : [],
    ...missing.length ? [`Missing: ${missing.join(", ")}`] : [],
    "",
    "Commands I will run:",
    ...steps.map((s) => `  ${shownCommand(s.argv)}`),
    ...steps.some((s) => s.sudo) ? ["", "Some of these run with sudo; you may be asked for your password."] : [],
    "",
    "Files go to ~/.pi/agent; anything it replaces is backed up first.",
    `Undo any time: ${setupCmd(ctx)} uninstall`,
    `This takes ${minutes(steps)}.`
  ];
}
async function piVersionText(ctx) {
  if (!ctx.which("pi")) return "pi not installed";
  const r2 = await ctx.run("pi", ["--version"], { timeoutMs: 8e3 });
  return `pi ${(r2.stdout || r2.stderr).trim().split("\n")[0] || "(version unknown)"}`;
}
async function isRoot(ctx) {
  const r2 = await ctx.run("id", ["-u"], { timeoutMs: 3e3 });
  return r2.code === 0 && r2.stdout.trim() === "0";
}
async function rootIfNeeded(ctx, tools) {
  const manager = packageManager(ctx);
  if (!manager || manager === "brew" || !TOOLS.some((t2) => tools.includes(t2.tool) && !ctx.which(t2.tool))) return false;
  return isRoot(ctx);
}
function reportOnly(ctx, steps, manual, missing, skipNpm) {
  for (const tool of missing) ctx.err(`warning: ${tool} is not installed; install it with: ${installCommand(ctx, tool)}`);
  if (steps.length && skipNpm) ctx.err("--skip-npm was given, so nothing was installed. To let the installer do this for you, re-run without --skip-npm.");
  else if (steps.length) ctx.err("To let the installer do this for you, re-run with --install-prereqs.");
  for (const m2 of manual) if (!steps.length) ctx.err(`  ${m2.tool}: ${m2.link}`);
}
async function runStep(ctx, step, nonInteractive) {
  const command = shownCommand(step.argv);
  if (step.sudo && !ctx.which("sudo")) {
    throw new SetupError(`sudo is not available. Run this as root, then re-run ./install.sh:
  ${command.replace(/^sudo (-n )?/, "")}`);
  }
  ctx.out(`\u2192 ${step.label}: ${command}`);
  appendLog(ctx, `
$ ${command}
`);
  const run2 = async () => {
    const result3 = await ctx.run(step.argv[0], step.argv.slice(1), { timeoutMs: 18e5, inherit: step.sudo && !nonInteractive });
    appendLog(ctx, `${result3.stdout}${result3.stderr}
[exit ${result3.code}]
`);
    return result3;
  };
  const r2 = await (step.piPrefix ? installWithPiChunks(ctx, step.piPrefix, run2) : run2());
  if (r2.code === 0 && !r2.timedOut) {
    ctx.out(`\u2713 ${step.label}`);
    return;
  }
  record2(ctx, { label: step.label, command });
  const why = r2.timedOut ? "timed out" : `exit code ${r2.code}`;
  const hint = step.sudo && nonInteractive ? "\nsudo needs your password: run ./install.sh in a terminal." : "";
  throw new SetupError(`\u2717 ${step.label} failed (${why}): ${command}${hint}
Details: ${logPath(ctx)}
Fix the problem, then re-run ./install.sh: it continues from here.`);
}
async function gather(ctx, scope, interactive, probeVersion) {
  const plan = planPrereqs(ctx, { tools: scope.tools, interactive, isRoot: await rootIfNeeded(ctx, scope.tools) });
  const pi = scope.pi ? await piStep(ctx, probeVersion) : {};
  const missing = TOOLS.filter((t2) => scope.tools.includes(t2.tool) && !ctx.which(t2.tool)).map((t2) => t2.tool);
  return { steps: [...plan.steps, ...pi.step ? [pi.step] : []], manual: plan.manual, missing: pi.step ? [...missing, "pi"] : missing, piWarning: pi.warning };
}
async function ensurePrereqs(ctx, options, prompter, scope) {
  const readOnly = options.dryRun || options.plan;
  const consent = consentFor(options, Boolean(prompter), scope.fresh);
  const pending2 = await gather(ctx, scope, Boolean(prompter), !readOnly);
  if (pending2.piWarning) ctx.err(`warning: ${pending2.piWarning}`);
  const done = (ran, declined) => ({
    ran,
    declined,
    stillMissing: TOOLS.filter((t2) => scope.tools.includes(t2.tool) && !ctx.which(t2.tool)).map((t2) => t2.tool)
  });
  if (!pending2.steps.length) {
    if (!readOnly) for (const m2 of pending2.manual) ctx.err(`warning: ${m2.tool} is not installed; install it from ${m2.link}`);
    return done(0, false);
  }
  if (readOnly) {
    ctx.out("Prerequisites that would be installed:");
    for (const s of pending2.steps) ctx.out(`Would run: ${formatCommand(s.argv)}`);
    return done(0, false);
  }
  if (consent === "no") {
    reportOnly(ctx, pending2.steps, pending2.manual, pending2.missing, options.skipNpm);
    return done(0, true);
  }
  const lines2 = firstScreen(ctx, scope.tools, pending2.missing, pending2.steps, await piVersionText(ctx));
  if (consent === "ask" && prompter) {
    const stopped = previousStop(ctx);
    if (stopped) lines2.unshift(`Last time this stopped at: ${stopped}. Continuing from there.`, "");
    prompter.note(lines2.join("\n"), "Before we start");
    const ok = await prompter.confirm({ message: "Continue?", initial: true });
    if (ok === CANCEL || ok !== true) {
      ctx.err(`Skipped. Nothing was installed. To do it later: ./install.sh --install-prereqs
Or by hand:
${pending2.steps.map((s) => `  ${formatCommand(s.argv)}`).join("\n")}`);
      return done(0, true);
    }
  } else lines2.forEach((l2) => ctx.out(l2));
  const nonInteractive = !prompter;
  for (const step of pending2.steps) await runStep(ctx, step, nonInteractive);
  record2(ctx, void 0);
  const after = done(pending2.steps.length, false);
  for (const tool of after.stillMissing.filter((t2) => !isRequired(t2) || t2 === "fd")) {
    ctx.err(`warning: ${tool} is still not on PATH (installed to ~/.local/bin? add it to PATH)`);
  }
  return after;
}
function linkNotes(ctx, extras2) {
  return extras2.filter((id) => id in EXTRA_LINKS && !ctx.which(EXTRA_LINKS[id])).map((id) => {
    const def = TOOLS.find((t2) => t2.tool === EXTRA_LINKS[id]);
    return `${id} needs ${def.tool}, which pi-setup does not install: ${def.link}`;
  });
}
var statePath, minutes;
var init_prereqs_run = __esm({
  "src/prereqs-run.ts"() {
    init_install_log();
    init_prereqs();
    init_pi_chunks();
    init_doctor_checks();
    init_types();
    init_install_log();
    statePath = (ctx) => join62(ctx.home, ".local/state/pi-setup/bootstrap.json");
    minutes = (steps) => steps.some((s) => s.system) ? "about 2-5 minutes" : "about a minute";
  }
});

// src/services.ts
import { existsSync as existsSync35, mkdirSync as mkdirSync21, readFileSync as readFileSync35, statSync as statSync23 } from "node:fs";
import { join as join63, resolve as resolve15 } from "node:path";
import { userInfo } from "node:os";
function serviceUser(env) {
  return (env.USER ?? "").replace(/[^A-Za-z0-9-]/g, "") || "pi-setup";
}
function systemdUnits(home) {
  const dir = join63(home, ".config/systemd/user");
  return [
    {
      path: join63(dir, "pi-cleanup.service"),
      content: Buffer.from(
        "[Unit]\nDescription=pi-setup scheduled cleanup\n\n[Service]\nType=oneshot\nEnvironment=PYTHONDONTWRITEBYTECODE=1\nExecStart=%h/.pi/agent/bin/pi-cleanup --scheduled\n"
      )
    },
    {
      path: join63(dir, TIMER),
      content: Buffer.from("[Unit]\nDescription=pi-setup scheduled cleanup (daily)\n\n[Timer]\nOnCalendar=*-*-* 03:00:00\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n")
    }
  ];
}
function launchdUnit(ctx, id) {
  const name = LAUNCHD_NAME[id];
  const src = join63(ctx.repoDir, "agent", "launchd", `com.example.${name}.plist`);
  if (!name || !existsSync35(src)) return void 0;
  const user = serviceUser(ctx.env);
  const text4 = readFileSync35(src, "utf8").split("__HOME__").join(xml(ctx.home)).split("com.example.").join(`com.${user}.`);
  return { unit: { path: join63(ctx.home, "Library/LaunchAgents", `com.${user}.${name}.plist`), content: Buffer.from(text4) }, label: `com.${user}.${name}` };
}
function expectedUnit(ctx, id) {
  if (ctx.platform === "darwin") {
    const name = LAUNCHD_NAME[id];
    const label = `com.${serviceUser(ctx.env)}.${name}`;
    return name ? { kind: "launchd", label, file: join63(ctx.home, "Library/LaunchAgents", `${label}.plist`) } : void 0;
  }
  return id === "cleanup" ? { kind: "systemd", label: TIMER, file: join63(ctx.home, ".config/systemd/user", TIMER) } : void 0;
}
function planServices(ctx, manifest, on) {
  const out = { actions: [], records: {}, notes: [] };
  for (const def of COMPONENTS.filter((c2) => c2.service)) {
    if (!on[def.id] || available(def.id, ctx) !== true) {
      out.records[def.id] = { on: false };
      continue;
    }
    let kind = "launchd";
    let label = "";
    let units = [];
    if (ctx.platform === "darwin") {
      const l2 = launchdUnit(ctx, def.id);
      if (l2) {
        units = [l2.unit];
        label = l2.label;
      }
    } else {
      kind = "systemd";
      label = TIMER;
      units = systemdUnits(ctx.home);
    }
    if (!units.length) {
      out.records[def.id] = { on: false };
      continue;
    }
    let managed = true;
    const actions = [];
    for (const u3 of units) {
      const rel = homeRel(ctx.home, u3.path);
      const there = existsSync35(u3.path) && statSync23(u3.path).isFile();
      if (!there) actions.push({ op: "install", path: u3.path, content: u3.content, mode: 420, existed: false, decision: "new" });
      else if (readFileSync35(u3.path).equals(u3.content)) actions.push({ op: "adopt", path: u3.path });
      else if (manifest?.files[rel] && fileSha(u3.path) === manifest.files[rel].sha256) {
        actions.push({ op: "install", path: u3.path, content: u3.content, mode: 420, existed: true, decision: "update" });
      } else {
        managed = false;
        out.notes.push(`left your ${u3.path.replace(`${ctx.home}/`, "~/")}; pi-setup does not load or remove it`);
      }
    }
    if (managed) out.actions.push(...actions);
    out.records[def.id] = { on: true, service: { kind, label, files: units.map((u3) => homeRel(ctx.home, u3.path)), managed } };
  }
  return out;
}
function launchdSkipReason(ctx) {
  if (ctx.noLaunchd) return "--no-launchd was given";
  if (resolve15(ctx.home) !== resolve15(ctx.userHome ?? userInfo().homedir)) return "HOME is not the real user home";
  return void 0;
}
function skipLaunchd(ctx) {
  const reason = launchdSkipReason(ctx);
  if (reason) ctx.out(`skipping launchd load/unload: ${reason}`);
  return Boolean(reason);
}
async function sh(ctx, cmd, args) {
  try {
    const r2 = await ctx.run(cmd, args, { timeoutMs: TIMEOUT });
    return { ok: r2.code === 0 && !r2.timedOut, text: `${r2.stdout}${r2.stderr}`.trim() };
  } catch (error) {
    return { ok: false, text: error.message };
  }
}
async function syncServices(ctx, components, changed, dryRun) {
  for (const [id, c2] of Object.entries(components)) {
    const svc = c2.service;
    if (!c2.on || !svc?.managed) continue;
    const plist = join63(ctx.home, svc.files[0]);
    const domain = `gui/${uid()}`;
    if (svc.kind === "launchd") {
      if (skipLaunchd(ctx)) continue;
      if (dryRun) {
        ctx.out(`would load ${svc.label} (launchctl bootstrap ${domain} ${plist})`);
        continue;
      }
      mkdirSync21(join63(ctx.home, ".pi/agent/logs"), { recursive: true });
      const loaded = (await sh(ctx, "launchctl", ["print", `${domain}/${svc.label}`])).ok;
      if (loaded && !svc.files.some((f) => changed.has(join63(ctx.home, f)))) continue;
      if (loaded) await sh(ctx, "launchctl", ["bootout", `${domain}/${svc.label}`]);
      const r2 = await sh(ctx, "launchctl", ["bootstrap", domain, plist]);
      if (!r2.ok) ctx.err(`warning: could not load ${id}: launchctl bootstrap ${domain} ${plist}`);
      else ctx.out(`loaded ${svc.label}`);
    } else {
      if (dryRun) {
        ctx.out(`would enable ${svc.label} (systemctl --user enable --now ${svc.label})`);
        continue;
      }
      if (!ctx.which("systemctl")) {
        ctx.out(`note: systemctl not found; start ${id} later with: systemctl --user enable --now ${svc.label}`);
        continue;
      }
      await sh(ctx, "systemctl", ["--user", "daemon-reload"]);
      const r2 = await sh(ctx, "systemctl", ["--user", "enable", "--now", svc.label]);
      if (!r2.ok) ctx.err(`warning: could not enable ${id}: systemctl --user enable --now ${svc.label}`);
      else ctx.out(`enabled ${svc.label}`);
    }
  }
}
function unloadLine(svc) {
  return svc.kind === "launchd" ? `boot out ${svc.label} (launchctl bootout gui/${uid()}/${svc.label})` : `disable ${svc.label} (systemctl --user disable --now ${svc.label})`;
}
async function unloadService(ctx, svc) {
  if (!svc.managed) return;
  if (svc.kind === "launchd" && skipLaunchd(ctx)) return;
  const [cmd, args] = svc.kind === "launchd" ? ["launchctl", ["bootout", `gui/${uid()}/${svc.label}`]] : ["systemctl", ["--user", "disable", "--now", svc.label]];
  if (svc.kind === "systemd" && !ctx.which("systemctl")) return;
  let text4;
  try {
    const r2 = await ctx.run(cmd, args, { timeoutMs: TIMEOUT });
    if (r2.code === 0 && !r2.timedOut) return;
    text4 = r2.timedOut ? "timed out" : `${r2.stdout}${r2.stderr}`.trim();
    if (!r2.timedOut && (NOT_LOADED.test(text4) || svc.kind === "launchd" && [3, 113].includes(r2.code))) return;
  } catch (error) {
    text4 = error.message;
  }
  ctx.err(`warning: could not stop ${svc.label} (${text4.split("\n")[0] || "failed"}); remove it by hand: ${cmd} ${args.join(" ")}`);
}
async function reloadSystemd(ctx, svc) {
  if (svc.managed && svc.kind === "systemd" && ctx.which("systemctl")) await sh(ctx, "systemctl", ["--user", "daemon-reload"]);
}
var LAUNCHD_NAME, TIMER, TIMEOUT, xml, isService, uid, NOT_LOADED;
var init_services = __esm({
  "src/services.ts"() {
    init_components();
    init_manifest();
    LAUNCHD_NAME = { "docker-guardian": "docker-guardian", cleanup: "pi-cleanup", "secret-sweep": "secret-sweep", "disk-growth": "disk-growth", holds: "holds" };
    TIMER = "pi-cleanup.timer";
    TIMEOUT = 5e3;
    xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    isService = (id) => COMPONENTS.some((c2) => c2.id === id && c2.service);
    uid = () => typeof process.getuid === "function" ? process.getuid() : 0;
    NOT_LOADED = /no such process|could not find service|not loaded|not found|does not exist|no such file|unit .* not loaded/i;
  }
});

// src/doctor-components.ts
import { existsSync as existsSync36, lstatSync as lstatSync11, readlinkSync as readlinkSync4, statSync as statSync24 } from "node:fs";
import { join as join64 } from "node:path";
async function isLoaded(ctx, kind, label) {
  try {
    const r2 = kind === "launchd" ? await ctx.run("launchctl", ["print", `gui/${uid()}/${label}`], { timeoutMs: 5e3 }) : await ctx.run("systemctl", ["--user", "is-active", label], { timeoutMs: 5e3 });
    return r2.code === 0 && !r2.timedOut;
  } catch {
    return false;
  }
}
function lanesChecks(ctx) {
  const bin = join64(ctx.home, ".local/bin/lanes");
  const target = join64(ctx.home, ".local/share/pi-setup/lanes/lanes.mjs");
  let linked = false;
  let present2 = false;
  try {
    const stat2 = lstatSync11(bin);
    present2 = true;
    linked = stat2.isSymbolicLink() && readlinkSync4(bin) === target;
  } catch {
  }
  const good = linked && existsSync36(target);
  const fix = good ? void 0 : present2 && !linked ? "move ~/.local/bin/lanes away, then pi-setup install --with lanes" : "pi-setup install --with lanes";
  let config;
  let configError = "";
  const root = findLocalRoot(void 0, ctx);
  if (root) {
    try {
      config = loadConfig(root);
    } catch (e) {
      configError = e.message;
    }
  }
  let installedPreapproval = false;
  try {
    installedPreapproval = preapprovalDefault(join64(ctx.home, ".local/share/pi-setup/lanes/templates"));
  } catch (e) {
    configError ||= e.message;
  }
  const enabled = config ? config.launch.preapproveMcp : installedPreapproval;
  const backend = detectBackend(config?.terminal.backend || "auto", ctx);
  return [
    check2("lanes", good ? "ok" : "warn", good ? "lanes is installed" : "lanes link or bundle is missing or points elsewhere", fix),
    check2("lanes-git", ctx.which("git") ? "ok" : "warn", ctx.which("git") ? "git is on PATH" : "git is missing", ctx.which("git") ? void 0 : "install git"),
    check2("lanes-terminal", "ok", backend === "print" ? "print (no Terminal.app, iTerm or tmux detected; lanes start will print the command)" : backend),
    check2("lanes-preapprove-mcp", configError ? "warn" : "ok", configError || `MCP preapproval is ${enabled ? "on (trusts project MCP server definitions)" : "off"}${config ? ` in ${join64(root, "lanes.json")}` : " for new folders (no lanes.json found)"}`)
  ];
}
async function componentChecks(ctx, manifest) {
  const comps = manifest?.components;
  if (!comps) return [];
  const checks2 = [];
  for (const def of COMPONENTS.filter((c2) => c2.service)) {
    const unit = expectedUnit(ctx, def.id);
    if (!unit) continue;
    const id = `service:${def.id}`;
    const rec = comps[def.id];
    const exists = existsSync36(unit.file);
    if (rec?.on && rec.service?.managed) {
      const manual = unit.kind === "launchd" ? `launchctl bootstrap gui/${uid()} ${unit.file}` : `systemctl --user enable --now ${unit.label}`;
      const skipped = unit.kind === "launchd" ? launchdSkipReason(ctx) : void 0;
      if (skipped) {
        checks2.push(check2(id, "ok", `launchd load/unload skipped: ${skipped}`));
        continue;
      }
      checks2.push(await isLoaded(ctx, unit.kind, unit.label) ? check2(id, "ok", `${unit.label} is loaded`) : check2(id, "warn", `${unit.label} is not loaded`, manual));
    } else if (rec?.on && !rec.service?.managed) {
      checks2.push(check2(id, "ok", `${unit.file.replace(`${ctx.home}/`, "~/")} is not managed by pi-setup; left alone`));
    } else if (exists) {
      checks2.push(check2(id, "ok", `${def.id} is turned off but a unit exists at ${unit.file.replace(`${ctx.home}/`, "~/")}; left alone`));
    }
  }
  if (comps.codescene?.on) {
    const dir = join64(ctx.home, ".agents/skills");
    const missing = CS_SKILLS.filter((n3) => {
      try {
        return !statSync24(join64(dir, n3)).isDirectory();
      } catch {
        return true;
      }
    });
    checks2.push(
      ctx.which("cs-mcp") ? check2("codescene-mcp", "ok", "cs-mcp is on PATH") : check2("codescene-mcp", "warn", "cs-mcp not found on PATH", "install cs-mcp: https://github.com/codescene-oss/codescene-mcp-server#readme"),
      ctx.env.CS_ACCESS_TOKEN ? check2("codescene-token", "ok", "CS_ACCESS_TOKEN is set") : check2("codescene-token", "warn", "CS_ACCESS_TOKEN is not set", "export CS_ACCESS_TOKEN=<your token> in your shell profile (pi-setup never stores it)"),
      missing.length === 0 ? check2("codescene-skills", "ok", "CodeScene skills are present") : check2("codescene-skills", "warn", `CodeScene skills missing: ${missing.join(", ")}`, "copy skills/<name> from https://github.com/codescene-oss/codescene-mcp-server/tree/main/skills to ~/.agents/skills/")
    );
  }
  if (comps.lanes?.on) checks2.push(...lanesChecks(ctx));
  return checks2;
}
var check2;
var init_doctor_components = __esm({
  "src/doctor-components.ts"() {
    init_terminal();
    init_config();
    init_components();
    init_services();
    check2 = (id, status2, detail, fix) => ({ id, title: id, status: status2, detail, ...fix ? { fix } : {} });
  }
});

// src/doctor-compact.ts
function packageLine(checks2, skipNpm) {
  const npm2 = checks2.find((c2) => c2.id === "npm" && c2.status !== "ok" && c2.status !== "skip");
  const named = checks2.filter((c2) => c2.id.startsWith("package:"));
  const count = npm2 ? npm2.items?.length || 1 : named.length;
  if (!count) return void 0;
  const why = skipNpm ? "you skipped npm; run ./install.sh" : "run ./install.sh to retry";
  return `${plural(count, "package")} not installed yet: ${why}`;
}
function toolLine(checks2) {
  const tools = checks2.filter((c2) => c2.id.startsWith("tool:")).map((c2) => c2.id.slice(5));
  return tools.length ? `${plural(tools.length, "tool")} not found: ${tools.join(", ")}` : void 0;
}
function missingCommandLine(checks2, pathEdited) {
  const cmds = checks2.filter((c2) => c2.id.startsWith("path:") && !(pathEdited && offPath(c2))).map((c2) => c2.id.slice(5));
  return cmds.length ? `${plural(cmds.length, "command")} missing or not on PATH: ${cmds.join(", ")}` : void 0;
}
function pathLine(checks2) {
  const path2 = checks2.find((c2) => c2.id === "path");
  return path2 ? `${path2.detail}; add them to your shell profile (./install.sh --edit-shell-profile does it)` : void 0;
}
function compactChecks(all, options) {
  const checks2 = all.filter((c2) => c2.status === "warn" || c2.status === "fail");
  const logins2 = loginLabels(checks2);
  const profile3 = checks2.find((c2) => c2.id === "profile" && !logins2.length);
  const lines2 = [
    packageLine(checks2, options.skipNpm),
    logins2.length ? `Log in to ${logins2.join(", ")} in pi (/login)` : void 0,
    profile3 ? `profile: ${profile3.detail}` : void 0,
    options.pathEdited ? void 0 : pathLine(checks2),
    toolLine(checks2),
    missingCommandLine(checks2, options.pathEdited),
    ...checks2.filter((c2) => !consumed(c2)).map((c2) => `${c2.id}: ${c2.detail}`)
  ].filter((line) => Boolean(line)).map((line) => line.split(options.home).join("~"));
  const shown = lines2.length > MAX_HEALTH_LINES ? [...lines2.slice(0, MAX_HEALTH_LINES - 1), `and ${lines2.length - MAX_HEALTH_LINES + 1} more: ./install.sh doctor`] : lines2;
  return { lines: shown, count: lines2.length, logins: logins2 };
}
function finishHealth(all, options) {
  const bad = all.filter((c2) => c2.status === "warn" || c2.status === "fail");
  const logins2 = loginLabels(bad);
  const optional = bad.filter((c2) => c2.id.startsWith("tool:") && OPTIONAL_TOOLS.has(c2.id.slice(5))).map((c2) => c2.id.slice(5));
  const problems = bad.filter((c2) => !informational(c2, options.skipNpm, logins2.length > 0)).map((c2) => `${c2.id}: ${c2.detail}`.split(options.home).join("~"));
  const npmSkipped = options.skipNpm && bad.some((c2) => c2.id === "npm" || c2.id.startsWith("package:"));
  const pending2 = bad.some((c2) => c2.id === "pending");
  const todos = (logins2.length ? 1 : 0) + (options.githubLogin ? 0 : 1) + (options.pathTodo ? 1 : 0) + (npmSkipped ? 1 : 0) + (pending2 ? 1 : 0);
  const extra = optional.length ? `, ${plural(optional.length, "optional tool")} not installed` : "";
  const line = problems.length ? `Health check: ${plural(problems.length, "problem")} to fix:` : `Health check: ok (${plural(todos, "to-do")}${extra})`;
  return { line, problems, optional, logins: logins2, todos, npmSkipped, pending: pending2 };
}
var MAX_HEALTH_LINES, loginLabels, plural, offPath, consumed, OPTIONAL_TOOLS, informational;
var init_doctor_compact = __esm({
  "src/doctor-compact.ts"() {
    init_types();
    MAX_HEALTH_LINES = 6;
    loginLabels = (checks2) => {
      const labels = /* @__PURE__ */ new Set();
      for (const c2 of checks2) {
        if (c2.id.startsWith("fallback:")) {
          const provider = c2.id.slice("fallback:".length).split("/")[0];
          labels.add(PROVIDER_LABELS[provider] ?? provider);
        } else if (c2.id === "profile") {
          const match = /^[^:]+: (.+) has no login$/.exec(c2.detail);
          for (const label of match?.[1].split(", ") ?? []) labels.add(label);
        }
      }
      return [...labels];
    };
    plural = (n3, word) => `${n3} ${word}${n3 === 1 ? "" : "s"}`;
    offPath = (c2) => c2.id.startsWith("path:") && c2.detail.includes("is not on PATH");
    consumed = (c2) => c2.id === "npm" || c2.id.startsWith("package:") || c2.id.startsWith("tool:") || c2.id === "path" || c2.id.startsWith("path:") || c2.id.startsWith("fallback:") || c2.id === "profile";
    OPTIONAL_TOOLS = /* @__PURE__ */ new Set(["gitleaks", "rtk", "docker", "tmux"]);
    informational = (c2, skipNpm, loginTodo) => (
      // A fallback or profile that fails only because a provider has no login is the login to-do, not a separate problem.
      loginTodo && (c2.id === "profile" || c2.id.startsWith("fallback:")) && / has no login/.test(c2.detail) || skipNpm && (c2.id === "npm" || c2.id.startsWith("package:")) || c2.status === "warn" && (c2.id === "profile" || c2.id === "gh" || c2.id === "models" || c2.id === "pending" || c2.id === "update" || c2.id.startsWith("fallback:") || c2.id.startsWith("provider:") || c2.id.startsWith("path") || c2.id.startsWith("tool:") && OPTIONAL_TOOLS.has(c2.id.slice(5)))
    );
  }
});

// src/doctor.ts
import { chmodSync as chmodSync3 } from "node:fs";
import { join as join65 } from "node:path";
function doctorExitCode(checks2) {
  return checks2.some((c2) => c2.status === "fail") ? 2 : checks2.some((c2) => c2.status === "warn") ? 1 : 0;
}
function render2(checks2) {
  return checks2.filter((c2) => c2.status !== "skip").flatMap((c2) => {
    const items = c2.items?.length ? ` (${c2.items.slice(0, 3).join(", ")}${c2.items.length > 3 ? ` and ${c2.items.length - 3} more` : ""})` : "";
    const line = `${c2.status === "ok" ? "\u2714" : c2.status === "warn" ? "\u26A0" : "\u2716"} ${c2.title}: ${c2.detail}${items}`;
    return c2.status === "ok" ? [line] : [line, `  fix: ${c2.fix}`];
  });
}
async function inspect2(ctx) {
  let manifest;
  try {
    manifest = readManifest(join65(ctx.home, ".pi/agent"));
    if (manifest) validateManifest(ctx.home, manifest);
  } catch {
    manifest = void 0;
  }
  const gathered = await gatherFacts(ctx, manifest);
  const local = localChecks(ctx, gathered.facts);
  const extras2 = await componentChecks(ctx, local.manifest);
  return { ...local, facts: gathered.facts, checks: [...local.checks, ...gathered.checks, ...extras2] };
}
async function runDoctor(ctx, options, baseCtx, prompter) {
  let report = await inspect2(ctx);
  const fixed = [];
  if (options.fix) {
    const fixable = new Set(report.checks.map((c2) => c2.fixable));
    if (fixable.has("prereq")) {
      const tools = report.checks.filter((c2) => c2.fixable === "prereq" && c2.id.startsWith("tool:")).map((c2) => c2.id.slice(5));
      const wantPi = report.checks.some((c2) => c2.fixable === "prereq" && c2.id === "pi");
      if (report.checks.some((c2) => c2.fixable === "prereq" && c2.id === "gh")) tools.push("gh");
      const result3 = await ensurePrereqs(ctx, { ...options, yes: false }, prompter, { tools: [...new Set(tools)], pi: wantPi, fresh: false });
      if (result3.ran) fixed.push("prereqs");
    }
    if (fixable.has("npm")) {
      const r2 = await ctx.run("npm", ["install", "--legacy-peer-deps"], { cwd: join65(ctx.home, ".pi/agent/npm"), inherit: !options.json, timeoutMs: 12e4 });
      if (r2.code === 0 && !r2.timedOut) fixed.push("npm");
    }
    if (fixable.has("restore") && report.facts.checkoutClean === true && report.facts.head && report.facts.head === report.manifest?.source.commit) {
      const r2 = await ctx.run(ctx.nodePath ?? process.execPath, [join65(ctx.repoDir, "installer/dist/pi-setup.mjs"), "install", "--yes", "--skip-npm"], { inherit: !options.json, timeoutMs: 12e4 });
      if (r2.code === 0 && !r2.timedOut) fixed.push("restore");
    }
    if (fixable.has("chmod") && report.manifest) {
      let changed = false;
      for (const rel of report.modePaths) {
        const path2 = fromHomeRel(ctx.home, rel);
        const entry2 = report.manifest.files[rel];
        if (fileSha(path2) !== entry2.sha256) continue;
        chmodSync3(path2, entry2.mode);
        changed = true;
      }
      if (changed) fixed.push("chmod");
    }
    report = await inspect2(ctx);
  }
  const exitCode = doctorExitCode(report.checks);
  if (options.json) baseCtx.out(JSON.stringify({ version: 1, exitCode, checks: report.checks, fixed }));
  else {
    const source = report.manifest?.source;
    ctx.out(`pi-setup doctor \u2014 profile ${report.profile || "none"}, installed ${source?.release || source?.commit?.slice(0, 7) || "unknown"}`);
    if (fixed.length) ctx.out(`Fixed: ${fixed.join(", ")}`);
    for (const line of render2(report.checks)) ctx.out(line);
    const names = [...new Set(report.checks.map((c2) => c2.fixable).filter(Boolean))];
    ctx.out(`${counts(report.checks)}.${!options.fix && names.length ? ` \`${setupCmd(ctx)} doctor --fix\` can fix: ${names.map((n3) => n3 === "prereq" ? "missing tools (asks first; --install-prereqs to skip the question)" : n3).join(", ")}.` : ""}`);
    if (exitCode) ctx.out(`Setup defect? Run \`${setupCmd(ctx)} report\` for versions and the reporting repository (https://github.com/woksin/pi-setup/issues).`);
  }
  return exitCode;
}
function installChecks(ctx, detection) {
  return localChecks(ctx, { providers: detection.providers, catalog: detection.catalog, github: detection.github.host ? detection.github : void 0, summary: true }).checks;
}
var counts;
var init_doctor = __esm({
  "src/doctor.ts"() {
    init_doctor_checks();
    init_doctor_probes();
    init_manifest();
    init_prereqs_run();
    init_doctor_components();
    init_doctor_checks();
    init_doctor_compact();
    counts = (checks2) => {
      const count = (status2) => checks2.filter((c2) => c2.status === status2).length;
      return `${count("ok")} ok, ${count("warn")} warnings, ${count("fail")} failures`;
    };
  }
});

// src/report.ts
function countActions(actions) {
  const installs = actions.filter((a2) => a2.op === "install");
  return {
    added: installs.filter((a2) => !a2.existed).length,
    changed: installs.filter((a2) => a2.existed).length,
    kept: actions.filter((a2) => a2.op === "keep").length,
    register: actions.filter((a2) => a2.op === "register").length,
    links: actions.filter((a2) => a2.op === "symlink").length
  };
}
function detectionLines(detection, probed = true) {
  const lines2 = [`OS: ${detection.os}`];
  lines2.push(`Tools: ${detection.tools.map((t2) => `${t2.name} ${t2.path ? "\u2713" : "\u2717"}`).join(", ")}`);
  const github = detection.github;
  lines2.push(`GitHub: ${github.login ? `${github.login}${github.host ? ` on ${github.host}` : ""}` : "no login found"}`);
  if (!probed) lines2.push("Providers: not probed in dry-run (pi probes can write state)");
  else lines2.push(
    "Providers: " + PROVIDER_IDS.map((id) => `${PROVIDER_LABELS[id]} ${symbol(detection.providers[id]?.status)}`).join(", ")
  );
  return lines2;
}
function symbol(status2) {
  if (status2 === "ready") return "\u2713";
  return status2 === "not_ready" ? "\u2717" : "?";
}
function summaryLines(args) {
  const { settings: settings3, choice, actions } = args;
  const counts2 = countActions(actions);
  const lines2 = [
    `GitHub login: ${settings3.githubUser} (${USER_SOURCES[settings3.userSource]})`,
    `Repositories root: ${settings3.reposRoot} (${ROOT_SOURCES[settings3.rootSource]})`,
    ...args.withDetection === false ? [] : detectionLines(args.detection, args.probed),
    `Profile: ${choice.name} (${choice.reason})${choice.provisional ? " [provisional]" : ""}`
  ];
  if (args.profile?.summary) lines2.push(args.profile.summary);
  if (args.kimi) lines2.push(args.kimi);
  lines2.push(
    `Files: ${counts2.added} new, ${counts2.changed} changed${counts2.kept ? `, ${counts2.kept} kept (changed by you)` : ""}${counts2.register ? ", register pi-questions" : ""}`,
    `npm install: ${args.skipNpm ? "skipped (--skip-npm)" : args.npm ? "yes" : "up to date"}`
  );
  if (args.components) {
    const word = (id) => `${COMPONENTS.find((c2) => c2.id === id)?.label} ${args.components?.[id]?.on ? "on" : "off"}`;
    lines2.push(`Extras: ${COMPONENTS.filter((c2) => c2.id !== "lanes").map((c2) => word(c2.id)).join(", ")}`);
    const lanes = args.components.lanes;
    const def = COMPONENTS.find((c2) => c2.id === "lanes");
    lines2.push(`lanes: ${hintFor(def, lanes.on, lanes.source)}`);
  }
  const kept = actions.filter((a2) => a2.op === "keep");
  if (kept.some((a2) => /\/\.pi\/agent\/(agents\/[^/]+\.md|workflows\/[^/]+\.js)$/.test(a2.path))) {
    lines2.push(KEPT_EDITS);
  }
  if (kept.some((a2) => a2.op === "keep" && a2.noMarkers)) {
    lines2.push("AGENTS.md has no pi-profile routing markers, so it is reconciled as a whole file; the new version is in AGENTS.md.pi-setup-new");
  }
  lines2.push(...args.componentNotes ?? []);
  for (const warning of args.warnings.filter((w) => w !== args.kimi)) lines2.push(`warning: ${warning}`);
  return lines2;
}
function lanesNextLines(installed) {
  return installed ? ["Optional: set up parallel sessions now: ./install.sh lanes"] : [];
}
function whatsNextLines(next) {
  const lines2 = [];
  if (next.pathMissing) {
    lines2.push(next.pathEdited ? "Open a new terminal so the PATH change takes effect." : "Add ~/.local/bin and ~/.pi/agent/bin to PATH, then open a new terminal.");
  }
  if (next.brewShellenv) lines2.push(`Add to your shell profile: eval "$(${next.brewShellenv} shellenv)"`);
  lines2.push("Start pi: pi");
  if (next.logins.length) lines2.push(`Log in: in pi, type /login for ${next.logins.join(", ")}`);
  lines2.push("Switch profile: pi-profile list, or ./install.sh --profile <name>");
  lines2.push("Check health any time: ./install.sh doctor");
  lines2.push(...lanesNextLines(Boolean(next.lanesOffered)));
  return lines2;
}
var USER_SOURCES, ROOT_SOURCES, KEPT_EDITS;
var init_report = __esm({
  "src/report.ts"() {
    init_types();
    init_components();
    USER_SOURCES = { flag: "from --user", saved: "saved in user.json", detected: "from gh", prompt: "you typed it", placeholder: "placeholder, pass --user" };
    ROOT_SOURCES = { flag: "from --repos-root", saved: "saved in user.json", scan: "best match found", default: "default", prompt: "you typed it" };
    KEPT_EDITS = "kept your edits; `pi-profile save` to adopt them into the profile";
  }
});

// src/uninstall.ts
import {
  copyFileSync as copyFileSync6,
  existsSync as existsSync37,
  lstatSync as lstatSync12,
  mkdirSync as mkdirSync22,
  readFileSync as readFileSync36,
  readlinkSync as readlinkSync5,
  renameSync as renameSync8,
  rmdirSync as rmdirSync3,
  statSync as statSync25,
  unlinkSync as unlinkSync7
} from "node:fs";
import { dirname as dirname17, join as join66 } from "node:path";
function restore(from, to) {
  mkdirSync22(dirname17(to), { recursive: true });
  try {
    renameSync8(from, to);
  } catch (error) {
    if (error.code !== "EXDEV") throw error;
    copyFileSync6(from, to);
    unlinkSync7(from);
  }
}
function lstatExists2(path2) {
  try {
    lstatSync12(path2);
    return true;
  } catch {
    return false;
  }
}
function rmdirIfEmpty(path2) {
  try {
    if (lstatSync12(path2).isDirectory()) rmdirSync3(path2);
  } catch {
  }
}
function retireFiles(ctx, piDir, m2, rels) {
  const sub = {
    ...structuredClone(m2),
    files: {},
    json: {},
    symlinks: {},
    dirs: [],
    pendingNew: void 0,
    components: void 0
  };
  for (const rel of rels) if (m2.files[rel]) sub.files[rel] = structuredClone(m2.files[rel]);
  const plan = new Plan(ctx, piDir, sub);
  const steps = plan.build();
  for (const rel of rels) {
    if (!(rel in sub.files)) continue;
    if (rel in plan.remaining.files) m2.files[rel] = plan.remaining.files[rel];
    else delete m2.files[rel];
  }
  return steps;
}
function retireSymlinks(ctx, m2, rels) {
  const steps = [];
  for (const rel of rels) {
    const entry2 = m2.symlinks[rel];
    if (!entry2) continue;
    const path2 = fromHomeRel(ctx.home, rel);
    const target = symlinkTarget(ctx.home, entry2.target);
    if (sameLink(path2, target) || sameLink(path2, entry2.target)) steps.push({ line: `remove ${path2}`, run: () => unlinkSync7(path2) });
    else steps.push({ line: `left ${path2}: no longer points at ${target}`, run: () => {
    } });
    delete m2.symlinks[rel];
  }
  return steps;
}
function revertOps(ctx, m2, rel, match, dryRun) {
  const entry2 = m2.json[rel];
  const mine = entry2?.ops.filter(match) ?? [];
  if (!entry2 || mine.length === 0) return [];
  const path2 = fromHomeRel(ctx.home, rel);
  const lines2 = [];
  let data;
  try {
    data = JSON.parse(readFileSync36(path2, "utf8"));
    if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error("not an object");
  } catch {
    if (!existsSync37(path2)) {
      entry2.ops = entry2.ops.filter((o) => !match(o));
      if (!entry2.ops.length) delete m2.json[rel];
      return [];
    }
    return [`left (cannot read as JSON): ${path2}`];
  }
  const left2 = [];
  for (const op of [...mine].reverse()) if (!undo(data, op)) left2.push(op);
  for (const op of left2) lines2.push(`left (changed by you): ${op.key} in ${path2}`);
  const done = mine.length - left2.length;
  if (done > 0) lines2.push(`${dryRun ? "would revert" : "revert"} ${done} change(s) made by pi-setup in ${path2}`);
  if (dryRun) return lines2;
  if (done > 0) {
    const tracked = m2.files[rel];
    const wasTracked = Boolean(tracked) && fileSha(path2) === tracked.sha256;
    entry2.edited ||= fileSha(path2) !== entry2.sha256After;
    atomicWrite(path2, `${JSON.stringify(data, null, 2)}
`, statSync25(path2).mode & 4095);
    const sha2 = sha256(readFileSync36(path2));
    entry2.sha256After = sha2;
    if (wasTracked) tracked.sha256 = sha2;
  }
  entry2.ops = entry2.ops.filter((o) => !match(o) || left2.includes(o));
  if (!entry2.ops.length) delete m2.json[rel];
  return lines2;
}
async function runUninstall(ctx, options, prompter) {
  const piDir = join66(ctx.home, ".pi", "agent");
  const manifest = readManifest(piDir);
  if (!manifest) {
    ctx.out(`No pi-setup manifest at ${manifestPath(piDir)}; nothing is tracked (installs older than this version are adopted by running ./install.sh once).`);
    return 0;
  }
  validateManifest(ctx.home, manifest);
  const plan = new Plan(ctx, piDir, manifest);
  const steps = plan.build();
  for (const step of steps) ctx.out(step.line);
  if (steps.length === 0) ctx.out("Nothing to remove.");
  if (options.dryRun) {
    ctx.out("Nothing was removed (--dry-run).");
    return 0;
  }
  if (prompter) {
    const answer = await prompter.confirm({ message: "Uninstall?", initial: false });
    if (prompter.isCancel(answer) || answer !== true) {
      ctx.err("Cancelled; nothing removed.");
      return 1;
    }
  } else if (!options.yes) {
    throw new SetupError("uninstall changes files; pass --yes to run it without a prompt (or --dry-run to preview)");
  }
  for (const step of steps) await step.run();
  delete plan.remaining.components;
  finalize(ctx, piDir, manifest, plan.remaining);
  return 0;
}
function finalize(ctx, piDir, old, left2) {
  const empty = Object.keys(left2.files).length + Object.keys(left2.json).length + Object.keys(left2.symlinks).length === 0;
  if (empty) {
    if (existsSync37(manifestPath(piDir))) unlinkSync7(manifestPath(piDir));
  } else {
    left2.dirs = left2.dirs.filter((d) => lstatExists2(fromHomeRel(ctx.home, d)));
    saveIfChanged(piDir, old, left2, ctx.now());
  }
  const cache = join66(piDir, ".pi-setup/update-check.json");
  if (existsSync37(cache)) unlinkSync7(cache);
  tidy(piDir);
  const rest = listBackups(piDir, pinnedBackups(empty ? void 0 : left2));
  for (const rel of [...left2.dirs].sort((a2, b) => b.split("/").length - a2.split("/").length || (a2 < b ? 1 : -1))) {
    rmdirIfEmpty(fromHomeRel(ctx.home, rel));
  }
  if (empty && rest.length > 0) ctx.out(`Left in place (may hold your versions): ${backupsDir(piDir)}; remove with: ./install.sh backups prune --keep 0`);
  else if (!empty) ctx.out(`Some files were left; their record stays in ${manifestPath(piDir)}.`);
  ctx.out("Uninstalled.");
}
var sameLink, Plan;
var init_uninstall = __esm({
  "src/uninstall.ts"() {
    init_fsx();
    init_backups();
    init_manifest();
    init_settings();
    init_services();
    init_types();
    init_settings();
    sameLink = (path2, target) => {
      try {
        return lstatSync12(path2).isSymbolicLink() && readlinkSync5(path2) === target;
      } catch {
        return false;
      }
    };
    Plan = class {
      steps = [];
      /** What is left in the manifest once the steps ran. */
      remaining;
      backups;
      ctx;
      m;
      constructor(ctx, piDir, m2) {
        this.ctx = ctx;
        this.m = m2;
        this.remaining = structuredClone(m2);
        this.backups = backupsDir(piDir);
      }
      abs(rel) {
        return fromHomeRel(this.ctx.home, rel);
      }
      backupFile(rel) {
        if (!rel) return void 0;
        const path2 = join66(this.backups, rel);
        return existsSync37(path2) ? path2 : void 0;
      }
      add(line, run2) {
        this.steps.push({ line, run: run2 });
      }
      build() {
        for (const c2 of Object.values(this.m.components ?? {})) {
          const svc = c2.service;
          if (svc?.managed) this.add(unloadLine(svc), () => unloadService(this.ctx, svc));
        }
        const deleted = /* @__PURE__ */ new Set();
        for (const [rel, entry2] of Object.entries(this.m.files)) if (this.file(rel, entry2)) deleted.add(rel);
        for (const [rel, sha2] of Object.entries(this.m.pendingNew ?? {})) {
          const path2 = this.abs(rel);
          if (fileSha(path2) === sha2) this.add(`remove ${path2}`, () => unlinkSync7(path2));
          delete this.remaining.pendingNew;
        }
        for (const [rel, link] of Object.entries(this.m.symlinks)) this.symlink(rel, link.target);
        for (const [rel, entry2] of Object.entries(this.m.json)) {
          if (deleted.has(rel)) delete this.remaining.json[rel];
          else this.json(rel, entry2);
        }
        for (const c2 of Object.values(this.m.components ?? {})) {
          const svc = c2.service;
          if (svc?.managed && svc.kind === "systemd") this.add("reload systemd (systemctl --user daemon-reload)", () => reloadSystemd(this.ctx, svc));
        }
        return this.steps;
      }
      /** Returns whether the file ends up removed or restored. */
      file(rel, entry2) {
        const path2 = this.abs(rel);
        this.pending(rel, entry2);
        if (!lstatExists2(path2)) {
          delete this.remaining.files[rel];
          return false;
        }
        const backup = this.backupFile(entry2.backup);
        if (fileSha(path2) !== entry2.sha256) {
          const note2 = backup ? `; your pre-install version: ${backup}` : "";
          this.add(`left (changed by you): ${path2}${note2}`, () => {
          });
          if (!entry2.backup) delete this.remaining.files[rel];
          return false;
        }
        if (entry2.origin === "replaced" && backup) {
          this.add(`restore ${path2} (from ${backup})`, () => {
            unlinkSync7(path2);
            restore(backup, path2);
          });
        } else if (entry2.origin === "replaced") {
          this.add(`left (pre-install backup is missing): ${path2}`, () => {
          });
          delete this.remaining.files[rel];
          return false;
        } else {
          this.add(`remove ${path2}`, () => unlinkSync7(path2));
        }
        delete this.remaining.files[rel];
        return true;
      }
      pending(rel, entry2) {
        if (!entry2.pending) return;
        const path2 = this.abs(entry2.pending.path);
        const expected = entry2.pending.sha256;
        if (fileSha(path2) === expected) this.add(`remove ${path2}`, () => unlinkSync7(path2));
        if (this.remaining.files[rel]) delete this.remaining.files[rel].pending;
      }
      symlink(rel, target) {
        const path2 = this.abs(rel);
        const targetPath = symlinkTarget(this.ctx.home, target);
        if (sameLink(path2, targetPath) || sameLink(path2, target)) this.add(`remove ${path2}`, () => unlinkSync7(path2));
        delete this.remaining.symlinks[rel];
      }
      json(rel, entry2) {
        const path2 = this.abs(rel);
        if (!lstatExists2(path2)) {
          delete this.remaining.json[rel];
          return;
        }
        const backup = this.backupFile(entry2.backup);
        if (!entry2.edited && fileSha(path2) === entry2.sha256After && (entry2.created || backup)) {
          if (entry2.created) this.add(`remove ${path2}`, () => unlinkSync7(path2));
          else this.add(`restore ${path2} (from ${backup})`, () => {
            unlinkSync7(path2);
            restore(backup, path2);
          });
          delete this.remaining.json[rel];
          return;
        }
        this.add(`revert ${path2} (${entry2.ops.length} change(s) made by pi-setup)`, () => this.revert(rel, path2, entry2));
      }
      revert(rel, path2, entry2) {
        const left2 = [];
        let data;
        try {
          data = JSON.parse(readFileSync36(path2, "utf8"));
          if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error("not an object");
        } catch {
          this.ctx.err(`left (cannot read as JSON): ${path2}`);
          return;
        }
        for (const op of [...entry2.ops].reverse()) {
          if (!undo(data, op)) left2.push(op);
        }
        if (entry2.created && Object.keys(data).length === 0 && left2.length === 0) {
          unlinkSync7(path2);
          delete this.remaining.json[rel];
          return;
        }
        const mode = statSync25(path2).mode & 4095;
        atomicWrite(path2, `${JSON.stringify(data, null, 2)}
`, mode);
        if (left2.length === 0) {
          delete this.remaining.json[rel];
        } else {
          this.remaining.json[rel] = { ...entry2, ops: left2.reverse(), sha256After: sha256(readFileSync36(path2)) };
          for (const op of left2) this.ctx.err(`left (changed by you): ${op.key} in ${path2}`);
        }
      }
    };
  }
});

// src/retire.ts
import { existsSync as existsSync38, readFileSync as readFileSync37 } from "node:fs";
import { join as join67 } from "node:path";
function wasOn(manifest, current, id) {
  const saved2 = manifest?.components?.[id];
  return saved2 ? saved2.on : current[id] === true;
}
function leftWebPackages(ctx, manifest) {
  const path2 = join67(ctx.home, PI, "settings.json");
  if (!existsSync38(path2)) return [];
  let packages2;
  try {
    packages2 = JSON.parse(readFileSync37(path2, "utf8")).packages;
  } catch {
    return [];
  }
  const added = (manifest.json[`${PI}settings.json`]?.ops ?? []).flatMap((o) => o.op === "array-add" && isWebPackageOp(o) ? [o.value] : []);
  return Array.isArray(packages2) ? packages2.filter((p) => isWebPackage(p) && !added.some((v) => deepEqual(v, p))).map(packageSource) : [];
}
async function retire(ctx, piDir, manifest, off, dryRun) {
  if (!manifest || off.length === 0) return manifest;
  const m2 = structuredClone(manifest);
  const steps = [];
  const lines2 = [];
  const files2 = (rels) => {
    for (const step of retireFiles(ctx, piDir, m2, rels)) steps.push(step);
  };
  for (const id of off) {
    const svc = m2.components?.[id]?.service;
    if (svc) {
      if (svc.managed) steps.push({ line: unloadLine(svc), run: () => unloadService(ctx, svc) });
      files2(svc.files);
      if (svc.managed && svc.kind === "systemd") steps.push({ line: "reload systemd (systemctl --user daemon-reload)", run: () => reloadSystemd(ctx, svc) });
    }
    if (id === "lanes") {
      files2(Object.keys(m2.files).filter((rel) => rel.startsWith(".local/share/pi-setup/lanes/")));
      steps.push(...retireSymlinks(ctx, m2, [".local/bin/lanes"]));
    }
    if (id === "cratis") files2(Object.keys(m2.files).filter((rel) => rel.startsWith(PI) && isCratisFile(rel.slice(PI.length))));
    if (id === "web") {
      lines2.push(...revertOps(ctx, m2, `${PI}settings.json`, isWebPackageOp, dryRun));
      for (const p of leftWebPackages(ctx, m2)) lines2.push(`left ${p} in settings.json (not added by pi-setup)`);
    }
    if (id === "codescene") {
      lines2.push(...revertOps(ctx, m2, `${PI}mcp-adapter.json`, (op) => op.op === "set" && op.key === "mcpServers", dryRun));
    }
    if (m2.components?.[id]) m2.components[id] = { on: false };
  }
  for (const step of steps) {
    ctx.out(dryRun ? `would ${step.line}` : step.line);
    if (!dryRun) await step.run();
  }
  for (const line of lines2) (line.startsWith("left") ? ctx.err : ctx.out)(line);
  if (dryRun) return manifest;
  saveIfChanged(piDir, manifest, m2, ctx.now());
  return m2;
}
var PI;
var init_retire = __esm({
  "src/retire.ts"() {
    init_components();
    init_settings();
    init_manifest();
    init_uninstall();
    init_services();
    PI = ".pi/agent/";
  }
});

// src/finish.ts
import { join as join68 } from "node:path";
async function applyPlain({ ctx, options, r: r2, applyOptions, manifest, off, editPath }) {
  const live = await retire(ctx, join68(ctx.home, ".pi", "agent"), manifest, off, options.dryRun);
  const result3 = await apply(ctx, r2.actions, applyOptions, live);
  if (result3.code === 0) {
    await syncServices(ctx, r2.records, installedPaths(r2), options.dryRun);
    configureShellPath(ctx, editPath, options.dryRun || options.plan);
  }
  return result3;
}
async function applySteps(run2, quiet, spin) {
  const { ctx, options, r: r2, applyOptions, manifest, off, editPath } = run2;
  const live = await retire(quiet, join68(ctx.home, ".pi", "agent"), manifest, off, options.dryRun);
  const result3 = await apply(quiet, r2.actions, { ...applyOptions, spinner: spin }, live);
  if (result3.code !== 0) return result3;
  if (Object.values(r2.records).some((c2) => c2.on && c2.service?.managed)) spin.message?.("Setting up schedules");
  await syncServices(quiet, r2.records, installedPaths(r2), options.dryRun);
  if (editPath && missingBinDirs(ctx).length) spin.message?.("Adding PATH entries");
  configureShellPath(quiet, editPath, options.dryRun, true);
  return result3;
}
async function applyGuided(run2, p) {
  const { ctx } = run2;
  const held = { out: [], err: [] };
  const quiet = { ...ctx, out: (line) => held.out.push(line), err: (line) => held.err.push(line) };
  const spin = p.spinner();
  spin.start("Backing up your current files");
  let result3;
  try {
    result3 = await applySteps(run2, quiet, spin);
  } finally {
    spin.stop(spinnerEnd(result3, run2.options.dryRun));
    held.out.forEach((line) => ctx.out(line));
    held.err.forEach((line) => ctx.err(line));
  }
  return result3;
}
function guidedNotes(p, e) {
  const pathEdited = e.editPath && e.pathMissing;
  const compact = compactChecks(installChecks(e.ctx, e.detection), { home: e.ctx.home, skipNpm: e.options.skipNpm, pathEdited });
  if (compact.lines.length) p.note(compact.lines.join("\n"), "Still to finish");
  const logins2 = [.../* @__PURE__ */ new Set([...missingLogins(e.profile, e.ready), ...compact.logins])];
  p.note(whatsNextLines({ pathMissing: e.pathMissing, pathEdited, logins: logins2, lanesOffered: e.offerLanes, brewShellenv: e.ctx.env.PI_SETUP_BREW_SHELLENV }).join("\n"), "What's next");
  return compact.count;
}
function lanesOffered(r2, options, ok) {
  return ok && !options.dryRun && !options.plan && r2.components.lanes.on;
}
var installedPaths, spinnerEnd;
var init_finish = __esm({
  "src/finish.ts"() {
    init_apply();
    init_doctor();
    init_profiles();
    init_report();
    init_retire();
    init_services();
    init_shell_path();
    installedPaths = (r2) => new Set(r2.actions.filter((a2) => a2.op === "install").map((a2) => a2.path));
    spinnerEnd = (result3, dryRun) => result3?.code !== 0 ? "Install did not finish" : dryRun ? "Dry run finished" : "Installed";
  }
});

// src/args.ts
function isAbsoluteOrHome(value) {
  return value.startsWith("/") || value.startsWith("~");
}
function parseArgs(argv, cwd) {
  const options = {
    command: "install",
    component: "pi-setup",
    open: false,
    sub: "list",
    keep: 10,
    ref: "",
    help: false,
    dryRun: false,
    user: "",
    reposRoot: "",
    dir: "",
    profile: "",
    yes: false,
    skipNpm: false,
    reinstallNpm: false,
    noLaunchd: false,
    editShellProfile: false,
    noEditShellProfile: false,
    preapproveMcp: false,
    plan: false,
    json: false,
    fix: false,
    installPrereqs: void 0,
    with: [],
    without: []
  };
  let args = argv[0] === "install" ? argv.slice(1) : argv;
  if (args[0] === "uninstall" || args[0] === "update" || args[0] === "backups" || args[0] === "doctor" || args[0] === "lanes" || args[0] === "report") {
    options.command = args[0];
    args = args.slice(1);
    if (options.command === "backups" && (args[0] === "list" || args[0] === "prune")) {
      options.sub = args[0];
      args = args.slice(1);
    }
  }
  const allowed = ALLOWED[options.command];
  for (let i2 = 0; i2 < args.length; i2++) {
    const arg = args[i2];
    if (arg === "--dir" && options.command !== "lanes") return { ok: false, error: `--dir is not valid for ${options.command}` };
    if ((arg === "--component" || arg === "--open") && options.command !== "report") return { ok: false, error: `${arg} is not valid for ${options.command}` };
    if (arg === "--fix" && options.command !== "doctor") return { ok: false, error: `--fix is not valid for ${options.command}` };
    if (allowed && (arg in BOOLEAN_FLAGS || VALUE_FLAGS.has(arg)) && !allowed.includes(arg)) {
      return { ok: false, error: `${arg} is not valid for ${options.command}` };
    }
    if (arg === "--install-prereqs" || arg === "--no-install-prereqs") {
      if (allowed && !allowed.includes(arg)) return { ok: false, error: `${arg} is not valid for ${options.command}` };
      const value = arg === "--install-prereqs";
      if (options.installPrereqs !== void 0 && options.installPrereqs !== value) return { ok: false, error: "--install-prereqs and --no-install-prereqs cannot be used together" };
      options.installPrereqs = value;
    } else if (arg in BOOLEAN_FLAGS) {
      options[BOOLEAN_FLAGS[arg]] = true;
    } else if (VALUE_FLAGS.has(arg)) {
      const value = args[i2 + 1];
      if (value === void 0 || value === "" || value.startsWith("--")) {
        return { ok: false, error: `Missing value for ${arg}` };
      }
      i2++;
      if (arg === "--keep") {
        if (!/^\d+$/.test(value)) return { ok: false, error: "--keep needs a non-negative integer" };
        options.keep = Number(value);
        continue;
      }
      if (arg === "--ref") {
        if (value.startsWith("-")) return { ok: false, error: "--ref must be a tag or commit, not an option" };
        options.ref = value;
        continue;
      }
      if (arg === "--with" || arg === "--without") {
        if (!isComponentId(value)) return { ok: false, error: `unknown component '${value}' for ${arg}; valid ids: ${COMPONENT_IDS.join(", ")}` };
        (arg === "--with" ? options.with : options.without).push(value);
        continue;
      }
      if (arg === "--component") options.component = value;
      else if (arg === "--user") options.user = value;
      else if (arg === "--profile") options.profile = value;
      else if (arg === "--dir") options.dir = isAbsoluteOrHome(value) ? value : `${cwd}/${value}`;
      else options.reposRoot = isAbsoluteOrHome(value) ? value : `${cwd}/${value}`;
    } else {
      return { ok: false, error: `Unknown argument: ${arg}` };
    }
  }
  if (options.command === "doctor" && options.installPrereqs !== void 0 && !options.fix) return { ok: false, error: `--${options.installPrereqs ? "" : "no-"}install-prereqs needs --fix for doctor` };
  const both = options.with.filter((id) => options.without.includes(id));
  if (both.length) return { ok: false, error: `${both.join(", ")} is in both --with and --without; valid ids: ${COMPONENT_IDS.join(", ")}` };
  return { ok: true, options };
}
function isInteractive(options, env, stdinTTY, stdoutTTY) {
  return stdinTTY && stdoutTTY && !env.CI && !options.yes && !options.json && !options.plan && !options.dryRun;
}
var USAGE, VALUE_FLAGS, COMMON, ALLOWED, BOOLEAN_FLAGS;
var init_args = __esm({
  "src/args.ts"() {
    init_components();
    USAGE = `Usage: ./install.sh [install] [options]
       ./install.sh uninstall [--dry-run] [--yes]
       ./install.sh update [--dry-run] [--ref <tag>] [--yes] [--skip-npm]
       ./install.sh backups [list | prune --keep <n> [--dry-run]]
       ./install.sh doctor [--fix] [--json]
       ./install.sh lanes [--dir <folder>]
       ./install.sh report [--component <name>] [--open]

  --dry-run             show what would change, write nothing
  --plan                print the full plan (detection, profile, actions), write nothing
  --json                print one JSON object on stdout (combine with --plan or --dry-run)
  --user <login>        GitHub login (default: saved, then gh, then ask)
  --repos-root <dir>    repositories root (default: saved, then ~/repos; interactive runs suggest a detected root)
  --profile <name|auto> profile to apply (default: the active one, else chosen from your logins)
  --with <id> / --without <id>  turn an extra on or off: ${COMPONENT_IDS.join(", ")}
  --preapprove-mcp      trust project MCP server definitions for new lanes folders (default: off)
  --yes                 never prompt; on a fresh machine this also installs missing prerequisites and pi
  --install-prereqs     install missing prerequisites and pi without asking (apt shows its sudo command)
  --no-install-prereqs  only check and report prerequisites, never install them
  --skip-npm            do not run npm install in ~/.pi/agent/npm; also installs no prerequisites, even with --install-prereqs
  --reinstall-npm       run npm install even when package.json and the lock file are unchanged
  --no-launchd          do not load or unload launchd jobs
  --edit-shell-profile  append the PATH snippet to your shell profile (a fresh install does this by default)
  --no-edit-shell-profile  never touch your shell profile
  --help                this text`;
    VALUE_FLAGS = /* @__PURE__ */ new Set(["--dir", "--user", "--repos-root", "--profile", "--ref", "--keep", "--with", "--without", "--component"]);
    COMMON = ["--help", "--dry-run"];
    ALLOWED = {
      install: void 0,
      lanes: ["--help", "--dir"],
      report: ["--help", "--component", "--open"],
      doctor: ["--help", "--json", "--fix", "--install-prereqs", "--no-install-prereqs"],
      uninstall: [...COMMON, "--yes", "--no-launchd"],
      update: [...COMMON, "--yes", "--skip-npm", "--ref"],
      backups: [...COMMON, "--keep"]
    };
    BOOLEAN_FLAGS = {
      "--dry-run": "dryRun",
      "--yes": "yes",
      "--skip-npm": "skipNpm",
      "--reinstall-npm": "reinstallNpm",
      "--no-launchd": "noLaunchd",
      "--edit-shell-profile": "editShellProfile",
      "--no-edit-shell-profile": "noEditShellProfile",
      "--preapprove-mcp": "preapproveMcp",
      "--plan": "plan",
      "--json": "json",
      "--fix": "fix",
      "--open": "open",
      "--help": "help"
    };
  }
});

// src/reconcile.ts
import { existsSync as existsSync39, mkdtempSync as mkdtempSync2, readFileSync as readFileSync38, rmSync as rmSync5, writeFileSync as writeFileSync14 } from "node:fs";
import { tmpdir as tmpdir2 } from "node:os";
import { join as join69 } from "node:path";
function newVersionNeedsWrite(newPath, content) {
  return !(existsSync39(newPath) && readFileSync38(newPath).equals(content));
}
function reconcile(actions, manifest, home) {
  const conflicts2 = [];
  const out = actions.map((action) => {
    if (action.op !== "install" || action.merge) return action;
    if (!action.existed || !existsSync39(action.path)) return { ...action, decision: "new" };
    const entry2 = manifest?.files[homeRel(home, action.path)];
    if (!action.noMarkers) {
      if (!entry2) return { ...action, decision: "replace" };
      if (fileSha(action.path) === entry2.sha256) return { ...action, decision: "update" };
    }
    const newPath = `${action.path}.pi-setup-new`;
    const keep2 = {
      op: "keep",
      path: action.path,
      newPath,
      content: action.content,
      mode: action.mode,
      mtimeMs: action.mtimeMs,
      write: newVersionNeedsWrite(newPath, action.content),
      ...action.noMarkers ? { noMarkers: true } : {}
    };
    conflicts2.push(keep2);
    return keep2;
  });
  return { actions: out, conflicts: conflicts2 };
}
function applyTakes(actions, takes) {
  return actions.map((a2) => a2.op === "keep" && takes.has(a2.path) ? { op: "install", path: a2.path, content: a2.content, mode: a2.mode, mtimeMs: a2.mtimeMs, existed: true, decision: "take" } : a2);
}
async function diffText(ctx, conflict) {
  const dir = mkdtempSync2(join69(tmpdir2(), "pisetup-diff."));
  try {
    const tmp = join69(dir, "new");
    writeFileSync14(tmp, conflict.content);
    const result3 = await ctx.run("diff", ["-u", conflict.path, tmp], { timeoutMs: 1e4 });
    if (result3.code === null || result3.code > 1) return `(diff is not available; the new version is in ${conflict.newPath})`;
    const lines2 = result3.stdout.split("\n");
    if (lines2.length <= 1) return "(no differences)";
    return lines2.slice(0, DIFF_LINES).join("\n") + (lines2.length > DIFF_LINES ? `
\u2026 ${lines2.length - DIFF_LINES} more lines` : "");
  } finally {
    rmSync5(dir, { recursive: true, force: true });
  }
}
var DIFF_LINES;
var init_reconcile = __esm({
  "src/reconcile.ts"() {
    init_manifest();
    DIFF_LINES = 200;
  }
});

// src/setup-issue.ts
import { readFileSync as readFileSync39, readdirSync as readdirSync25 } from "node:fs";
import { arch, release } from "node:os";
import { join as join70 } from "node:path";
function reportRepo(component) {
  if (Object.values(REPORT_REPOS).includes(component)) return component;
  const name = component.replace(/^@[^/]+\//, "");
  const repo = Object.hasOwn(REPORT_REPOS, name) ? REPORT_REPOS[name] : void 0;
  if (component.startsWith("@") && !repo?.startsWith(component.slice(1).split("/")[0] + "/")) return void 0;
  return repo;
}
function readJson3(path2) {
  try {
    return JSON.parse(readFileSync39(path2, "utf8"));
  } catch {
    return void 0;
  }
}
function version2(value) {
  return typeof value === "string" && /^v?\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(value) ? value : void 0;
}
async function setupVersion(ctx) {
  const source = readJson3(join70(ctx.home, ".pi/agent/.pi-setup/manifest.json"))?.source;
  if (version2(source?.release)) return source.release;
  if (typeof source?.commit === "string" && /^[a-f0-9]{7,40}$/.test(source.commit)) return source.commit;
  const tag = await ctx.run("git", ["describe", "--tags", "--exact-match", "HEAD"], { cwd: ctx.repoDir, timeoutMs: 2e3 });
  if (tag.code === 0 && version2(tag.stdout.trim())) return tag.stdout.trim();
  const commit = await ctx.run("git", ["rev-parse", "HEAD"], { cwd: ctx.repoDir, timeoutMs: 2e3 });
  return commit.code === 0 && /^[a-f0-9]{40}$/.test(commit.stdout.trim()) ? commit.stdout.trim() : "unknown";
}
function packageVersions(ctx) {
  const dir = join70(ctx.home, ".pi/agent/npm/node_modules/@woksin");
  let names;
  try {
    names = readdirSync25(dir).sort();
  } catch {
    return ["woksin packages: none found"];
  }
  return names.filter((name) => /^[a-z0-9][a-z0-9-]*$/.test(name)).map((name) => `@woksin/${name}: ${version2(readJson3(join70(dir, name, "package.json"))?.version) ?? "unknown"}`);
}
async function runReport(ctx, options) {
  const target = reportRepo(options.component);
  if (!target) throw new SetupError(`unknown report component '${options.component}'; valid names: ${Object.keys(REPORT_REPOS).join(", ")}`);
  const pi = await ctx.run("pi", ["--version"], { timeoutMs: 3e3, env: { PI_OFFLINE: "1" } });
  const versions = [
    `pi-setup: ${await setupVersion(ctx)}`,
    `pi: ${pi.code === 0 ? version2(pi.stdout.trim()) ?? "unknown" : "unavailable"}`,
    ...packageVersions(ctx),
    `node: ${ctx.nodeVersion}`,
    `OS: ${ctx.platform} ${release()} (${arch()})`
  ];
  const block2 = `## Versions

\`\`\`text
${versions.join("\n")}
\`\`\``;
  ctx.out(`Target repository: ${target}

${block2}`);
  ctx.out("Search for duplicates first. Redact secrets, tokens, personal paths, private repo names and session content before sharing.");
  if (!options.open) return 0;
  const body = `## What happened

## Expected

## Exact command and output excerpt (redacted)

${block2}`;
  const result3 = await ctx.run("gh", ["issue", "create", "--repo", target, "--web", "--body", body], { inherit: true, timeoutMs: 15e3 });
  if (result3.code !== 0 || result3.timedOut) throw new SetupError("could not open the issue; check that gh is installed and logged in, or open https://github.com/" + target + "/issues");
  return 0;
}
var REPORT_REPOS;
var init_setup_issue = __esm({
  "src/setup-issue.ts"() {
    init_types();
    REPORT_REPOS = {
      "pi-setup": "woksin/pi-setup",
      installer: "woksin/pi-setup",
      agent: "woksin/pi-setup",
      extensions: "woksin/pi-setup",
      lib: "woksin/pi-setup",
      bin: "woksin/pi-setup",
      skills: "woksin/pi-setup",
      agents: "woksin/pi-setup",
      profiles: "woksin/pi-setup",
      "pi-questions": "woksin/pi-setup",
      "pi-jobs": "woksin/pi-jobs",
      "pi-recover": "woksin/pi-recover",
      "pi-context-budget": "woksin/pi-context-budget",
      "pi-orch": "woksin/pi-orch",
      "pi-anthropic-auth": "gotgenes/pi-anthropic-auth",
      "pi-subagents": "tintinweb/pi-subagents",
      piolium: "vigolium/piolium",
      donsetch: "dondai44423/donsetch",
      "pi-browser-use": "0xPlayerOne/pi-browser-use",
      "pi-mcp-adapter": "nicobailon/pi-mcp-adapter",
      "pi-web-access": "nicobailon/pi-web-access",
      pi: "earendil-works/pi",
      "pi-coding-agent": "earendil-works/pi",
      codescene: "codescene-oss/codescene-mcp-server"
    };
  }
});

// src/wizard.ts
async function askLogin(p, input) {
  if (input.options.user) return void 0;
  const known = savedString(input.saved, "githubUser") || input.detection.github.login || "";
  if (known) {
    const keep2 = await p.confirm({ message: `Use GitHub login ${known}?`, initial: true });
    if (p.isCancel(keep2)) return CANCEL;
    if (keep2 === true) return known;
  }
  const typed = await p.text({
    message: "GitHub login",
    initial: known,
    validate: (value) => validLogin(value.trim()) ? void 0 : "Enter a valid GitHub login"
  });
  return p.isCancel(typed) ? CANCEL : typed.trim();
}
function rootOptions(input) {
  const saved2 = savedString(input.saved, "reposRoot");
  const list = input.detection.candidates.map((c2) => ({ value: c2.path, label: c2.path, hint: `${c2.score} repositories` }));
  if (saved2 && !list.some((c2) => c2.value === saved2)) list.push({ value: saved2, label: saved2, hint: "saved" });
  list.push({ value: "", label: "Other\u2026", hint: "type a path" });
  return list;
}
function validateRoot(input) {
  return (value) => {
    try {
      normalizeRoot(value.trim() || "x", input.home, input.repoDir);
      return value.trim() ? void 0 : "Enter a path";
    } catch (error) {
      return error instanceof SetupError ? error.message : String(error);
    }
  };
}
function keepsDefaultRoot(input, picked) {
  const saved2 = savedString(input.saved, "reposRoot");
  const initial = input.detection.candidates[0]?.path ?? saved2;
  return picked === initial && (!saved2 || saved2 === picked);
}
async function askRoot(p, input) {
  if (input.options.reposRoot) return void 0;
  const picked = await p.select({
    message: "Where are your repositories?",
    options: rootOptions(input),
    initial: input.detection.candidates[0]?.path ?? savedString(input.saved, "reposRoot")
  });
  if (p.isCancel(picked)) return CANCEL;
  if (picked) return keepsDefaultRoot(input, picked) ? void 0 : picked;
  const typed = await p.text({ message: "Repositories root", initial: `${input.home}/repos`, validate: validateRoot(input) });
  return p.isCancel(typed) ? CANCEL : expandHome(typed.trim(), input.home);
}
function profileChoices(input) {
  const ready3 = readyProviders(input.detection);
  const pick2 = chooseProfile(ready3, input.profiles);
  const ordered = [
    ...input.profiles.filter((m2) => m2.name === pick2.name),
    ...input.profiles.filter((m2) => m2.name !== pick2.name).sort((a2, b) => b.rank - a2.rank)
  ];
  const options = ordered.map((m2) => ({ value: m2.name, ...profileOption(m2, ready3, m2.name === pick2.name, pick2.provisional && m2.name === pick2.name) }));
  const current = options.find((o) => o.value === input.initial.name && !o.disabled);
  return { options, initial: current?.value ?? options.find((o) => !o.disabled)?.value ?? pick2.name };
}
async function askProfile(p, input) {
  if (input.options.profile && input.options.profile !== "auto") return void 0;
  const { initial } = input;
  const answer = await p.select({
    message: `Profile ${initial.name}: ${initial.reason}`,
    options: [{ value: "keep", label: "Looks right" }, { value: "change", label: "Change\u2026" }],
    initial: "keep"
  });
  if (p.isCancel(answer)) return CANCEL;
  if (answer === "keep") return void 0;
  const choices = profileChoices(input);
  const chosen = await p.select({ message: "Pick a profile", options: choices.options, initial: choices.initial });
  return p.isCancel(chosen) ? CANCEL : chosen;
}
async function askComponents(p, input, root) {
  const rows = input.extras?.(root) ?? [];
  const missing = rows.filter((r2) => r2.unavailable && !r2.fixed);
  if (missing.length) p.note(missing.map((r2) => `${r2.label}: not available (${r2.unavailable})`).join("\n"), "Extras not available here");
  const asked = rows.filter((r2) => !r2.unavailable && !r2.fixed);
  if (asked.length === 0) return void 0;
  const picked = await p.multiselect({
    message: "Extras",
    options: asked.map((r2) => ({ value: r2.id, label: r2.label, hint: r2.hint })),
    initial: asked.filter((r2) => r2.initial).map((r2) => r2.id)
  });
  if (p.isCancel(picked)) return CANCEL;
  const chosen = new Set(picked);
  return Object.fromEntries(asked.map((r2) => [r2.id, chosen.has(r2.id)]));
}
function lanesEnabled(input, root, components) {
  const row = input.extras?.(root).find((r2) => r2.id === "lanes");
  if (row?.unavailable) return false;
  return Boolean(components?.lanes ?? row?.initial);
}
async function askPreapproval(p, input, root, components) {
  if (!lanesEnabled(input, root, components)) return void 0;
  if (input.options.preapproveMcp || input.preapproveMcp) return true;
  const answer = await p.confirm({ message: "Preapprove project MCP servers? This trusts project MCP server definitions in added repositories.", initial: false });
  return p.isCancel(answer) ? CANCEL : answer === true;
}
async function resolveConflicts(p, conflicts2, showDiff) {
  const takes = /* @__PURE__ */ new Set();
  let keepRest = false;
  for (const conflict of conflicts2) {
    if (keepRest) break;
    let withDiff = true;
    for (; ; ) {
      const options = [
        { value: "keep", label: `Keep mine (new version goes to ${conflict.newPath})` },
        { value: TAKE, label: "Take the new version (yours is backed up)" },
        ...withDiff ? [{ value: "diff", label: "Show the diff" }] : [],
        { value: "keep-all", label: "Keep mine for all remaining" }
      ];
      const answer = await p.select({ message: `${conflict.path} changed since install`, options, initial: "keep" });
      if (p.isCancel(answer)) return CANCEL;
      if (answer === "diff") {
        p.note(await showDiff(conflict), conflict.path);
        withDiff = false;
        continue;
      }
      if (answer === TAKE) takes.add(conflict.path);
      if (answer === "keep-all") keepRest = true;
      break;
    }
  }
  return takes;
}
var savedString, TAKE;
var init_wizard = __esm({
  "src/wizard.ts"() {
    init_profiles();
    init_detect();
    init_report();
    init_settings();
    init_types();
    savedString = (saved2, key) => typeof saved2[key] === "string" ? saved2[key] : "";
    TAKE = "take";
  }
});

// src/rails.ts
function initialFor(input, state2) {
  if (state2.profile) return { name: state2.profile, reason: "you picked it", provisional: false, source: "prompt" };
  if (input.initial.source !== "chooser" || input.readOnly) return input.initial;
  return chooseProfile(readyProviders(input.detection), input.profiles);
}
function currentInput(input, state2) {
  const rows = input.extras;
  return {
    ...input,
    saved: { ...input.saved, ...state2.user ? { githubUser: state2.user } : {}, ...state2.root ? { reposRoot: state2.root } : {} },
    detection: state2.root ? { ...input.detection, candidates: [{ path: state2.root, score: 0 }, ...input.detection.candidates.filter((c2) => c2.path !== state2.root)] } : input.detection,
    initial: initialFor(input, state2),
    extras: rows ? (root) => rows(root).map((row) => ({ ...row, initial: state2.components?.[row.id] ?? row.initial })) : void 0,
    preapproveMcp: state2.preapproveMcp ?? input.preapproveMcp
  };
}
async function you(p, input, state2) {
  const login = saved(input, "githubUser") || input.detection.github.login || "not found";
  p.note(`GitHub login: ${login} \u2014 used for your scheduled-job names and to find your repos`, "You");
  const answer = await askLogin(p, input);
  if (answer === CANCEL) return false;
  if (answer !== void 0) state2.user = answer;
  return true;
}
async function repos(p, input, state2) {
  p.note(`${rootFor(input)} \u2014 where lanes and Cratis checks look`, "Repositories");
  const answer = await askRoot(p, input);
  if (answer === CANCEL) return false;
  if (answer !== void 0) state2.root = answer;
  return true;
}
function loginLines(input) {
  const lines2 = PROVIDER_IDS.map((id) => {
    const status2 = input.detection.providers[id]?.status;
    const mark = status2 === "ready" ? "\u2713" : status2 === "not_ready" ? "\u2717" : "?";
    return `${PROVIDER_LABELS[id]} ${mark} (${ROLES[id]})`;
  });
  if (input.which && piMissing(input)) lines2.push("", `pi is not installed yet. Install it with: ${PI_INSTALL}`);
  return lines2.join("\n");
}
function refreshPi(input) {
  const path2 = input.which?.("pi");
  const tools = input.detection.tools;
  const known = tools.find((t2) => t2.name === "pi");
  if (known) known.path = path2;
  else tools.push({ name: "pi", path: path2 });
}
async function recheck(input) {
  refreshPi(input);
  const probed = await Promise.all(PROVIDER_IDS.map(async (id) => [id, await input.probe(id)]));
  for (const [id, state2] of probed) input.detection.providers[id] = state2;
}
function loginChoice(input, missingPi) {
  const none = readyProviders(input.detection).size === 0;
  return {
    message: missingPi ? "Install pi first" : "Log in to your AI providers",
    options: [
      { value: "continue", label: "Continue", hint: none ? "installs now; log in later" : "use what is logged in" },
      { value: "login", label: missingPi ? "Check again" : "Log in now, then check again", hint: missingPi ? PI_INSTALL : LOGIN_HOWTO }
    ],
    initial: none ? "login" : "continue"
  };
}
async function logins(p, input) {
  if (!input.probe || input.readOnly) {
    p.note(loginLines(input), "AI logins");
    return true;
  }
  for (; ; ) {
    const missingPi = Boolean(input.which && piMissing(input));
    p.note(loginLines(input), "AI logins");
    const answer = await p.select(loginChoice(input, missingPi));
    if (p.isCancel(answer)) return false;
    if (answer === "continue") return true;
    if (!missingPi) p.note(LOGIN_HOWTO, "Log in");
    await recheck(input);
  }
}
async function profile2(p, input, state2) {
  const answer = await askProfile(p, input);
  if (answer === CANCEL) return false;
  if (answer !== void 0) state2.profile = answer;
  return true;
}
async function extras(p, input, state2, customise) {
  const root = rootFor(input, state2);
  const components = customise ? await askComponents(p, input, root) : void 0;
  if (components === CANCEL) return false;
  if (components) state2.components = { ...state2.components, ...components };
  const trust = await askPreapproval(p, input, root, state2.components);
  if (trust === CANCEL) return false;
  state2.preapproveMcp = trust;
  return true;
}
function needsTrust(input) {
  const row = input.extras?.(rootFor(input)).find((r2) => r2.id === "lanes");
  return Boolean(row?.initial && !row.unavailable && !input.options.preapproveMcp && !input.preapproveMcp);
}
function header(p, index, total, title) {
  if (p.step) p.step(index, total, title);
  else p.note(`Step ${index} of ${total} \xB7 ${title}`);
}
async function conflicts(p, review) {
  if (!review.conflicts) return true;
  const answer = await p.select({
    message: `${review.conflicts} ${review.conflicts === 1 ? "file" : "files"} you edited`,
    options: [{ value: "keep", label: "Keep yours (recommended)" }, { value: "decide", label: "Decide per file" }],
    initial: "keep"
  });
  if (p.isCancel(answer)) return false;
  return answer !== "decide" || await review.decideConflicts();
}
async function changeStep(p, input, state2, steps) {
  const editable = STEPS.filter((step2) => step2.needed("custom", input));
  const answer = await p.select({
    message: "Change which step?",
    options: [...editable.map((step2) => ({ value: step2.id, label: step2.title })), { value: "review", label: "Back to Review" }],
    initial: editable[0]?.id ?? "review"
  });
  if (p.isCancel(answer)) return false;
  const step = editable.find((s) => s.id === answer);
  if (!step) return true;
  const index = steps.findIndex((s) => s.id === step.id);
  if (index >= 0) header(p, index + 1, steps.length + 1, step.title);
  else p.note(step.title, "Change a step");
  return step.run(p, currentInput(input, state2), state2, true);
}
async function prepareReview({ p, input, state: state2 }) {
  const review = input.review(state2);
  if (input.installed && !review.changes && !input.pathLine) return null;
  return await conflicts(p, review) ? review : CANCEL;
}
async function editReview(session) {
  const { p, input, state: state2, steps } = session;
  if (!await changeStep(p, input, state2, steps)) return CANCEL;
  return prepareReview(session);
}
async function reviewChoice({ p, steps, input, path: path2 }, review) {
  header(p, steps.length + 1, steps.length + 1, "Review");
  const pathRow = input.pathLine ? ["", `[${path2.on ? "x" : " "}] ${input.pathLine}`] : [];
  p.note([...review.summary(), ...pathRow].join("\n"), "Review");
  return p.select({
    message: "Review",
    options: [
      { value: "install", label: "Install (recommended)" },
      { value: "change", label: "Change a step\u2026" },
      ...input.pathLine ? [{ value: "path", label: path2.on ? "Don't change my shell profile" : "Add the PATH entries after all" }] : [],
      { value: "files", label: "Show every file" },
      { value: "cancel", label: "Cancel" }
    ],
    initial: "install"
  });
}
async function reviewLoop(session) {
  const { p } = session;
  let review = await prepareReview(session);
  while (review && review !== CANCEL) {
    const answer = await reviewChoice(session, review);
    if (p.isCancel(answer) || answer === "cancel") return false;
    if (answer === "install") return true;
    if (answer === "path") {
      session.path.on = !session.path.on;
      continue;
    }
    if (answer === "files") {
      p.note(review.files().join("\n"), "Every file");
      continue;
    }
    review = await editReview(session);
  }
  session.path.on = false;
  return review !== CANCEL;
}
async function runRails(p, input) {
  const installed = input.installed ? `pi-setup is installed (profile ${input.activeProfile ?? input.initial.name}). This updates it.` : "pi-setup sets up pi with our agents, profiles and tools.";
  p.note(`${installed}
Nothing is written until you confirm.
Ctrl-C quits at any time.`, "Welcome");
  const mode = await p.select({
    message: "How do you want to set up?",
    options: [
      { value: "recommended", label: input.installed ? "Update with your current choices (recommended)" : "Use our recommended setup", hint: "detects everything, asks only what it must" },
      { value: "custom", label: input.installed ? "Change settings step by step" : "Customise step by step" }
    ],
    initial: "recommended"
  });
  if (p.isCancel(mode)) return CANCEL;
  const selected = mode;
  const steps = STEPS.filter((step) => step.needed(selected, input));
  const state2 = {};
  for (const [index, step] of steps.entries()) {
    header(p, index + 1, steps.length + 1, step.title);
    if (!await step.run(p, currentInput(input, state2), state2, selected === "custom")) return CANCEL;
  }
  const path2 = { on: Boolean(input.pathLine) && input.pathDefault === true };
  if (!await reviewLoop({ p, input, state: state2, steps, path: path2 })) return CANCEL;
  return { ...state2, mode: selected, editPath: path2.on };
}
var saved, rootFor, ROLES, PI_INSTALL, LOGIN_HOWTO, piMissing, STEPS;
var init_rails = __esm({
  "src/rails.ts"() {
    init_detect();
    init_profiles();
    init_types();
    init_wizard();
    saved = (input, key) => typeof input.saved[key] === "string" ? input.saved[key] : "";
    rootFor = (input, state2 = {}) => state2.root || input.options.reposRoot || saved(input, "reposRoot") || input.detection.candidates[0]?.path || `${input.home}/repos`;
    ROLES = {
      anthropic: "main model in most profiles",
      "openai-codex": "coding in most profiles",
      "kimi-coding": "optional, research"
    };
    PI_INSTALL = "npm install -g @earendil-works/pi-coding-agent";
    LOGIN_HOWTO = "Open another terminal, run pi, type /login and pick the providers you have. Then come back here.";
    piMissing = (input) => !input.detection.tools.find((t2) => t2.name === "pi")?.path;
    STEPS = [
      { id: "you", title: "You", needed: (mode, i2) => !i2.options.user && (mode === "custom" || !(saved(i2, "githubUser") || i2.detection.github.login)), run: you },
      { id: "repos", title: "Repositories", needed: (mode, i2) => mode === "custom" && !i2.options.reposRoot, run: repos },
      { id: "logins", title: "AI logins", needed: (mode, i2) => mode === "custom" || readyProviders(i2.detection).size === 0, run: logins },
      { id: "profile", title: "Profile", needed: (mode, i2) => mode === "custom" && (!i2.options.profile || i2.options.profile === "auto"), run: profile2 },
      { id: "extras", title: "Extras", needed: (mode, i2) => needsTrust(i2) || mode === "custom" && Boolean(i2.extras?.(rootFor(i2)).some((r2) => !r2.fixed && !r2.unavailable)), run: extras }
    ];
  }
});

// node_modules/fast-string-truncated-width/dist/utils.js
var getCodePointsLength, isFullWidth, isWideNotCJKTNotEmoji;
var init_utils = __esm({
  "node_modules/fast-string-truncated-width/dist/utils.js"() {
    getCodePointsLength = /* @__PURE__ */ (() => {
      const SURROGATE_PAIR_RE = /[\uD800-\uDBFF][\uDC00-\uDFFF]/g;
      return (input) => {
        let surrogatePairsNr = 0;
        SURROGATE_PAIR_RE.lastIndex = 0;
        while (SURROGATE_PAIR_RE.test(input)) {
          surrogatePairsNr += 1;
        }
        return input.length - surrogatePairsNr;
      };
    })();
    isFullWidth = (x) => {
      return x === 12288 || x >= 65281 && x <= 65376 || x >= 65504 && x <= 65510;
    };
    isWideNotCJKTNotEmoji = (x) => {
      return x === 8987 || x === 9001 || x >= 12272 && x <= 12287 || x >= 12289 && x <= 12350 || x >= 12441 && x <= 12543 || x >= 12549 && x <= 12591 || x >= 12593 && x <= 12686 || x >= 12688 && x <= 12771 || x >= 12783 && x <= 12830 || x >= 12832 && x <= 12871 || x >= 12880 && x <= 19903 || x >= 65040 && x <= 65049 || x >= 65072 && x <= 65106 || x >= 65108 && x <= 65126 || x >= 65128 && x <= 65131 || x >= 127488 && x <= 127490 || x >= 127504 && x <= 127547 || x >= 127552 && x <= 127560 || x >= 131072 && x <= 196605 || x >= 196608 && x <= 262141;
    };
  }
});

// node_modules/fast-string-truncated-width/dist/index.js
var ANSI_RE, CONTROL_RE, CJKT_WIDE_RE, TAB_RE, EMOJI_RE, LATIN_RE, MODIFIER_RE, NO_TRUNCATION, getStringTruncatedWidth, dist_default;
var init_dist = __esm({
  "node_modules/fast-string-truncated-width/dist/index.js"() {
    init_utils();
    ANSI_RE = /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]|\u001b\]8;[^;]*;.*?(?:\u0007|\u001b\u005c)/y;
    CONTROL_RE = /[\x00-\x08\x0A-\x1F\x7F-\x9F]{1,1000}/y;
    CJKT_WIDE_RE = /(?:(?![\uFF61-\uFF9F\uFF00-\uFFEF])[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Tangut}]){1,1000}/yu;
    TAB_RE = /\t{1,1000}/y;
    EMOJI_RE = new RegExp("[\\u{1F1E6}-\\u{1F1FF}]{2}|\\u{1F3F4}[\\u{E0061}-\\u{E007A}]{2}[\\u{E0030}-\\u{E0039}\\u{E0061}-\\u{E007A}]{1,3}\\u{E007F}|(?:\\p{Emoji}\\uFE0F\\u20E3?|\\p{Emoji_Modifier_Base}\\p{Emoji_Modifier}?|\\p{Emoji_Presentation})(?:\\u200D(?:\\p{Emoji_Modifier_Base}\\p{Emoji_Modifier}?|\\p{Emoji_Presentation}|\\p{Emoji}\\uFE0F\\u20E3?))*", "yu");
    LATIN_RE = /(?:[\x20-\x7E\xA0-\xFF](?!\uFE0F)){1,1000}/y;
    MODIFIER_RE = new RegExp("\\p{M}+", "gu");
    NO_TRUNCATION = { limit: Infinity, ellipsis: "" };
    getStringTruncatedWidth = (input, truncationOptions = {}, widthOptions = {}) => {
      const LIMIT2 = truncationOptions.limit ?? Infinity;
      const ELLIPSIS = truncationOptions.ellipsis ?? "";
      const ELLIPSIS_WIDTH = truncationOptions?.ellipsisWidth ?? (ELLIPSIS ? getStringTruncatedWidth(ELLIPSIS, NO_TRUNCATION, widthOptions).width : 0);
      const ANSI_WIDTH = 0;
      const CONTROL_WIDTH = widthOptions.controlWidth ?? 0;
      const TAB_WIDTH = widthOptions.tabWidth ?? 8;
      const EMOJI_WIDTH = widthOptions.emojiWidth ?? 2;
      const FULL_WIDTH_WIDTH = 2;
      const REGULAR_WIDTH = widthOptions.regularWidth ?? 1;
      const WIDE_WIDTH = widthOptions.wideWidth ?? FULL_WIDTH_WIDTH;
      const PARSE_BLOCKS = [
        [LATIN_RE, REGULAR_WIDTH],
        [ANSI_RE, ANSI_WIDTH],
        [CONTROL_RE, CONTROL_WIDTH],
        [TAB_RE, TAB_WIDTH],
        [EMOJI_RE, EMOJI_WIDTH],
        [CJKT_WIDE_RE, WIDE_WIDTH]
      ];
      let indexPrev = 0;
      let index = 0;
      let length = input.length;
      let lengthExtra = 0;
      let truncationEnabled = false;
      let truncationIndex = length;
      let truncationLimit = Math.max(0, LIMIT2 - ELLIPSIS_WIDTH);
      let unmatchedStart = 0;
      let unmatchedEnd = 0;
      let width = 0;
      let widthExtra = 0;
      outer: while (true) {
        if (unmatchedEnd > unmatchedStart || index >= length && index > indexPrev) {
          const unmatched = input.slice(unmatchedStart, unmatchedEnd) || input.slice(indexPrev, index);
          lengthExtra = 0;
          for (const char of unmatched.replaceAll(MODIFIER_RE, "")) {
            const codePoint = char.codePointAt(0) || 0;
            if (isFullWidth(codePoint)) {
              widthExtra = FULL_WIDTH_WIDTH;
            } else if (isWideNotCJKTNotEmoji(codePoint)) {
              widthExtra = WIDE_WIDTH;
            } else {
              widthExtra = REGULAR_WIDTH;
            }
            if (width + widthExtra > truncationLimit) {
              truncationIndex = Math.min(truncationIndex, Math.max(unmatchedStart, indexPrev) + lengthExtra);
            }
            if (width + widthExtra > LIMIT2) {
              truncationEnabled = true;
              break outer;
            }
            lengthExtra += char.length;
            width += widthExtra;
          }
          unmatchedStart = unmatchedEnd = 0;
        }
        if (index >= length) {
          break outer;
        }
        for (let i2 = 0, l2 = PARSE_BLOCKS.length; i2 < l2; i2++) {
          const [BLOCK_RE, BLOCK_WIDTH] = PARSE_BLOCKS[i2];
          BLOCK_RE.lastIndex = index;
          if (BLOCK_RE.test(input)) {
            lengthExtra = BLOCK_RE === CJKT_WIDE_RE ? getCodePointsLength(input.slice(index, BLOCK_RE.lastIndex)) : BLOCK_RE === EMOJI_RE ? 1 : BLOCK_RE.lastIndex - index;
            widthExtra = lengthExtra * BLOCK_WIDTH;
            if (width + widthExtra > truncationLimit) {
              truncationIndex = Math.min(truncationIndex, index + Math.floor((truncationLimit - width) / BLOCK_WIDTH));
            }
            if (width + widthExtra > LIMIT2) {
              truncationEnabled = true;
              break outer;
            }
            width += widthExtra;
            unmatchedStart = indexPrev;
            unmatchedEnd = index;
            index = indexPrev = BLOCK_RE.lastIndex;
            continue outer;
          }
        }
        index += 1;
      }
      return {
        width: truncationEnabled ? truncationLimit : width,
        index: truncationEnabled ? truncationIndex : length,
        truncated: truncationEnabled,
        ellipsed: truncationEnabled && LIMIT2 >= ELLIPSIS_WIDTH
      };
    };
    dist_default = getStringTruncatedWidth;
  }
});

// node_modules/fast-string-width/dist/index.js
var NO_TRUNCATION2, fastStringWidth, dist_default2;
var init_dist2 = __esm({
  "node_modules/fast-string-width/dist/index.js"() {
    init_dist();
    NO_TRUNCATION2 = {
      limit: Infinity,
      ellipsis: "",
      ellipsisWidth: 0
    };
    fastStringWidth = (input, options = {}) => {
      return dist_default(input, NO_TRUNCATION2, options).width;
    };
    dist_default2 = fastStringWidth;
  }
});

// node_modules/fast-wrap-ansi/lib/main.js
function wrapAnsi(string, columns, options) {
  return String(string).normalize().split(CRLF_OR_LF).map((line) => exec(line, columns, options)).join("\n");
}
var ESC, CSI, END_CODE, ANSI_ESCAPE_BELL, ANSI_CSI, ANSI_OSC, ANSI_SGR_TERMINATOR, ANSI_ESCAPE_LINK, GROUP_REGEX, getClosingCode, wrapAnsiCode, wrapAnsiHyperlink, wrapWord, stringVisibleTrimSpacesRight, exec, CRLF_OR_LF;
var init_main2 = __esm({
  "node_modules/fast-wrap-ansi/lib/main.js"() {
    init_dist2();
    ESC = "\x1B";
    CSI = "\x9B";
    END_CODE = 39;
    ANSI_ESCAPE_BELL = "\x07";
    ANSI_CSI = "[";
    ANSI_OSC = "]";
    ANSI_SGR_TERMINATOR = "m";
    ANSI_ESCAPE_LINK = `${ANSI_OSC}8;;`;
    GROUP_REGEX = new RegExp(`(?:\\${ANSI_CSI}(?<code>\\d+)m|\\${ANSI_ESCAPE_LINK}(?<uri>.*)${ANSI_ESCAPE_BELL})`, "y");
    getClosingCode = (openingCode) => {
      if (openingCode >= 30 && openingCode <= 37)
        return 39;
      if (openingCode >= 90 && openingCode <= 97)
        return 39;
      if (openingCode >= 40 && openingCode <= 47)
        return 49;
      if (openingCode >= 100 && openingCode <= 107)
        return 49;
      if (openingCode === 1 || openingCode === 2)
        return 22;
      if (openingCode === 3)
        return 23;
      if (openingCode === 4)
        return 24;
      if (openingCode === 7)
        return 27;
      if (openingCode === 8)
        return 28;
      if (openingCode === 9)
        return 29;
      if (openingCode === 0)
        return 0;
      return void 0;
    };
    wrapAnsiCode = (code) => `${ESC}${ANSI_CSI}${code}${ANSI_SGR_TERMINATOR}`;
    wrapAnsiHyperlink = (url) => `${ESC}${ANSI_ESCAPE_LINK}${url}${ANSI_ESCAPE_BELL}`;
    wrapWord = (rows, word, columns) => {
      const characters = word[Symbol.iterator]();
      let isInsideEscape = false;
      let isInsideLinkEscape = false;
      let lastRow = rows.at(-1);
      let visible = lastRow === void 0 ? 0 : dist_default2(lastRow);
      let currentCharacter = characters.next();
      let nextCharacter = characters.next();
      let rawCharacterIndex = 0;
      while (!currentCharacter.done) {
        const character = currentCharacter.value;
        const characterLength = dist_default2(character);
        if (visible + characterLength <= columns) {
          rows[rows.length - 1] += character;
        } else {
          rows.push(character);
          visible = 0;
        }
        if (character === ESC || character === CSI) {
          isInsideEscape = true;
          isInsideLinkEscape = word.startsWith(ANSI_ESCAPE_LINK, rawCharacterIndex + 1);
        }
        if (isInsideEscape) {
          if (isInsideLinkEscape) {
            if (character === ANSI_ESCAPE_BELL) {
              isInsideEscape = false;
              isInsideLinkEscape = false;
            }
          } else if (character === ANSI_SGR_TERMINATOR) {
            isInsideEscape = false;
          }
        } else {
          visible += characterLength;
          if (visible === columns && !nextCharacter.done) {
            rows.push("");
            visible = 0;
          }
        }
        currentCharacter = nextCharacter;
        nextCharacter = characters.next();
        rawCharacterIndex += character.length;
      }
      lastRow = rows.at(-1);
      if (!visible && lastRow !== void 0 && lastRow.length && rows.length > 1) {
        rows[rows.length - 2] += rows.pop();
      }
    };
    stringVisibleTrimSpacesRight = (string) => {
      const words = string.split(" ");
      let last = words.length;
      while (last) {
        if (dist_default2(words[last - 1])) {
          break;
        }
        last--;
      }
      if (last === words.length) {
        return string;
      }
      return words.slice(0, last).join(" ") + words.slice(last).join("");
    };
    exec = (string, columns, options = {}) => {
      if (options.trim !== false && string.trim() === "") {
        return "";
      }
      let returnValue = "";
      let escapeCode;
      let escapeUrl;
      const words = string.split(" ");
      let rows = [""];
      let rowLength = 0;
      for (let index = 0; index < words.length; index++) {
        const word = words[index];
        if (options.trim !== false) {
          const row = rows.at(-1) ?? "";
          const trimmed = row.trimStart();
          if (row.length !== trimmed.length) {
            rows[rows.length - 1] = trimmed;
            rowLength = dist_default2(trimmed);
          }
        }
        if (index !== 0) {
          if (rowLength >= columns && (options.wordWrap === false || options.trim === false)) {
            rows.push("");
            rowLength = 0;
          }
          if (rowLength || options.trim === false) {
            rows[rows.length - 1] += " ";
            rowLength++;
          }
        }
        const wordLength = dist_default2(word);
        if (options.hard && wordLength > columns) {
          const remainingColumns = columns - rowLength;
          const breaksStartingThisLine = 1 + Math.floor((wordLength - remainingColumns - 1) / columns);
          const breaksStartingNextLine = Math.floor((wordLength - 1) / columns);
          if (breaksStartingNextLine < breaksStartingThisLine) {
            rows.push("");
          }
          wrapWord(rows, word, columns);
          rowLength = dist_default2(rows.at(-1) ?? "");
          continue;
        }
        if (rowLength + wordLength > columns && rowLength && wordLength) {
          if (options.wordWrap === false && rowLength < columns) {
            wrapWord(rows, word, columns);
            rowLength = dist_default2(rows.at(-1) ?? "");
            continue;
          }
          rows.push("");
          rowLength = 0;
        }
        if (rowLength + wordLength > columns && options.wordWrap === false) {
          wrapWord(rows, word, columns);
          rowLength = dist_default2(rows.at(-1) ?? "");
          continue;
        }
        rows[rows.length - 1] += word;
        rowLength += wordLength;
      }
      if (options.trim !== false) {
        rows = rows.map((row) => stringVisibleTrimSpacesRight(row));
      }
      const preString = rows.join("\n");
      let inSurrogate = false;
      for (let i2 = 0; i2 < preString.length; i2++) {
        const character = preString[i2];
        returnValue += character;
        if (!inSurrogate) {
          inSurrogate = character >= "\uD800" && character <= "\uDBFF";
          if (inSurrogate) {
            continue;
          }
        } else {
          inSurrogate = false;
        }
        if (character === ESC || character === CSI) {
          GROUP_REGEX.lastIndex = i2 + 1;
          const groupsResult = GROUP_REGEX.exec(preString);
          const groups = groupsResult?.groups;
          if (groups?.code !== void 0) {
            const code = Number.parseFloat(groups.code);
            escapeCode = code === END_CODE ? void 0 : code;
          } else if (groups?.uri !== void 0) {
            escapeUrl = groups.uri.length === 0 ? void 0 : groups.uri;
          }
        }
        if (preString[i2 + 1] === "\n") {
          if (escapeUrl) {
            returnValue += wrapAnsiHyperlink("");
          }
          const closingCode = escapeCode ? getClosingCode(escapeCode) : void 0;
          if (escapeCode && closingCode) {
            returnValue += wrapAnsiCode(closingCode);
          }
        } else if (character === "\n") {
          if (escapeCode && getClosingCode(escapeCode)) {
            returnValue += wrapAnsiCode(escapeCode);
          }
          if (escapeUrl) {
            returnValue += wrapAnsiHyperlink(escapeUrl);
          }
        }
      }
      return returnValue;
    };
    CRLF_OR_LF = /\r?\n/;
  }
});

// node_modules/sisteransi/src/index.js
var require_src = __commonJS({
  "node_modules/sisteransi/src/index.js"(exports, module) {
    "use strict";
    var ESC2 = "\x1B";
    var CSI2 = `${ESC2}[`;
    var beep = "\x07";
    var cursor3 = {
      to(x, y2) {
        if (!y2) return `${CSI2}${x + 1}G`;
        return `${CSI2}${y2 + 1};${x + 1}H`;
      },
      move(x, y2) {
        let ret = "";
        if (x < 0) ret += `${CSI2}${-x}D`;
        else if (x > 0) ret += `${CSI2}${x}C`;
        if (y2 < 0) ret += `${CSI2}${-y2}A`;
        else if (y2 > 0) ret += `${CSI2}${y2}B`;
        return ret;
      },
      up: (count = 1) => `${CSI2}${count}A`,
      down: (count = 1) => `${CSI2}${count}B`,
      forward: (count = 1) => `${CSI2}${count}C`,
      backward: (count = 1) => `${CSI2}${count}D`,
      nextLine: (count = 1) => `${CSI2}E`.repeat(count),
      prevLine: (count = 1) => `${CSI2}F`.repeat(count),
      left: `${CSI2}G`,
      hide: `${CSI2}?25l`,
      show: `${CSI2}?25h`,
      save: `${ESC2}7`,
      restore: `${ESC2}8`
    };
    var scroll = {
      up: (count = 1) => `${CSI2}S`.repeat(count),
      down: (count = 1) => `${CSI2}T`.repeat(count)
    };
    var erase3 = {
      screen: `${CSI2}2J`,
      up: (count = 1) => `${CSI2}1J`.repeat(count),
      down: (count = 1) => `${CSI2}J`.repeat(count),
      line: `${CSI2}2K`,
      lineEnd: `${CSI2}K`,
      lineStart: `${CSI2}1K`,
      lines(count) {
        let clear2 = "";
        for (let i2 = 0; i2 < count; i2++)
          clear2 += this.line + (i2 < count - 1 ? cursor3.up() : "");
        if (count)
          clear2 += cursor3.left;
        return clear2;
      }
    };
    module.exports = { cursor: cursor3, scroll, erase: erase3, beep };
  }
});

// node_modules/@clack/core/dist/index.mjs
import { styleText } from "node:util";
import { stdout, stdin } from "node:process";
import * as l from "node:readline";
import l__default from "node:readline";
import { ReadStream } from "node:tty";
function findCursor(s, o, l2) {
  if (!l2.some((r2) => !r2.disabled))
    return s;
  const t2 = s + o, n3 = Math.max(l2.length - 1, 0), e = t2 < 0 ? n3 : t2 > n3 ? 0 : t2;
  return l2[e]?.disabled ? findCursor(e, o < 0 ? -1 : 1, l2) : e;
}
function isAccessible(n3) {
  if (n3 !== void 0) return n3;
  if (settings2.accessible !== void 0) return settings2.accessible;
  const e = process.env.ACCESSIBLE;
  return e !== void 0 && e !== "" && e !== "0" && e !== "false";
}
function isActionKey(n3, e) {
  if (typeof n3 == "string")
    return settings2.aliases.get(n3) === e;
  for (const s of n3)
    if (s !== void 0 && isActionKey(s, e))
      return true;
  return false;
}
function diffLines(i2, s) {
  if (i2 === s) return;
  const e = i2.split(`
`), t2 = s.split(`
`), r2 = Math.max(e.length, t2.length), f = [];
  for (let n3 = 0; n3 < r2; n3++)
    e[n3] !== t2[n3] && f.push(n3);
  return {
    lines: f,
    numLinesBefore: e.length,
    numLinesAfter: t2.length,
    numLines: r2
  };
}
function isCancel(e) {
  return e === CANCEL_SYMBOL;
}
function setRawMode(e, r2) {
  const o = e;
  o.isTTY && o.setRawMode(r2);
}
function block({
  input: e = stdin,
  output: r2 = stdout,
  overwrite: o = true,
  hideCursor: n3 = true
} = {}) {
  const s = l.createInterface({
    input: e,
    output: r2,
    prompt: "",
    tabSize: 1
  });
  l.emitKeypressEvents(e, s), e instanceof ReadStream && e.isTTY && e.setRawMode(true);
  const t2 = (f, { name: a2, sequence: w }) => {
    const c2 = String(f);
    if (isActionKey([c2, a2, w], "cancel")) {
      n3 && r2.write(import_sisteransi.cursor.show), process.exit(0);
      return;
    }
    if (!o) return;
    const i2 = a2 === "return" ? 0 : -1, m2 = a2 === "return" ? -1 : 0;
    l.moveCursor(r2, i2, m2, () => {
      l.clearLine(r2, 1, () => {
        e.once("keypress", t2);
      });
    });
  };
  return n3 && r2.write(import_sisteransi.cursor.hide), e.once("keypress", t2), () => {
    e.off("keypress", t2), n3 && r2.write(import_sisteransi.cursor.show), e instanceof ReadStream && e.isTTY && !R && e.setRawMode(false), s.terminal = false, s.close();
  };
}
function wrapTextWithPrefix(e, r2, o, n3 = o, s = o, t2) {
  const f = getColumns(e ?? stdout);
  return wrapAnsi(r2, f - o.length, {
    hard: true,
    trim: false
  }).split(`
`).map((c2, i2, m2) => {
    const d = t2 ? t2(c2, i2) : c2;
    return i2 === 0 ? `${n3}${d}` : i2 === m2.length - 1 ? `${s}${d}` : `${o}${d}`;
  }).join(`
`);
}
function runValidation(e, a2) {
  if ("~standard" in e) {
    const n3 = e["~standard"].validate(a2);
    return n3 instanceof Promise ? n3.then((r2) => r2.issues?.at(0)?.message) : n3.issues?.at(0)?.message;
  }
  return e(a2);
}
var import_sisteransi, a$1, t, settings2, R, CANCEL_SYMBOL, getColumns, getRows, y, r, a, n$1, n2;
var init_dist3 = __esm({
  "node_modules/@clack/core/dist/index.mjs"() {
    init_main2();
    import_sisteransi = __toESM(require_src(), 1);
    a$1 = ["up", "down", "left", "right", "space", "enter", "cancel"];
    t = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December"
    ];
    settings2 = {
      actions: new Set(a$1),
      aliases: /* @__PURE__ */ new Map([
        // vim support
        ["k", "up"],
        ["j", "down"],
        ["h", "left"],
        ["l", "right"],
        ["", "cancel"],
        // opinionated defaults!
        ["escape", "cancel"]
      ]),
      messages: {
        cancel: "Canceled",
        error: "Something went wrong"
      },
      withGuide: true,
      accessible: void 0,
      date: {
        monthNames: [...t],
        messages: {
          required: "Please enter a valid date",
          invalidMonth: "There are only 12 months in a year",
          invalidDay: (n3, e) => `There are only ${n3} days in ${e}`,
          afterMin: (n3) => `Date must be on or after ${n3.toISOString().slice(0, 10)}`,
          beforeMax: (n3) => `Date must be on or before ${n3.toISOString().slice(0, 10)}`
        }
      }
    };
    R = globalThis.process.platform.startsWith("win");
    CANCEL_SYMBOL = /* @__PURE__ */ Symbol("clack:cancel");
    getColumns = (e) => "columns" in e && typeof e.columns == "number" ? e.columns : 80;
    getRows = (e) => "rows" in e && typeof e.rows == "number" ? e.rows : 20;
    y = class {
      input;
      output;
      _abortSignal;
      rl;
      opts;
      _render;
      _track = false;
      _prevFrame = "";
      _subscribers = /* @__PURE__ */ new Map();
      _cursor = 0;
      state = "initial";
      error = "";
      value;
      userInput = "";
      /**
       * Whether accessible (static, screen-reader friendly) output is enabled for
       * this prompt, resolved from the `accessible` option, the global setting,
       * and the `ACCESSIBLE` env var.
       */
      get accessible() {
        return isAccessible(this.opts.accessible);
      }
      constructor(t2, e = true) {
        const { input: i2 = stdin, output: s = stdout, render: r2, signal: n3, ...o } = t2;
        this.opts = o, this.onKeypress = this.onKeypress.bind(this), this.close = this.close.bind(this), this.render = this.render.bind(this), this._render = r2.bind(this), this._track = e, this._abortSignal = n3, this.input = i2, this.output = s;
      }
      /**
       * Unsubscribe all listeners
       */
      unsubscribe() {
        this._subscribers.clear();
      }
      /**
       * Set a subscriber with opts
       * @param event - The event name
       */
      setSubscriber(t2, e) {
        const i2 = this._subscribers.get(t2) ?? [];
        i2.push(e), this._subscribers.set(t2, i2);
      }
      /**
       * Subscribe to an event
       * @param event - The event name
       * @param cb - The callback
       */
      on(t2, e) {
        this.setSubscriber(t2, { cb: e });
      }
      /**
       * Subscribe to an event once
       * @param event - The event name
       * @param cb - The callback
       */
      once(t2, e) {
        this.setSubscriber(t2, { cb: e, once: true });
      }
      /**
       * Emit an event with data
       * @param event - The event name
       * @param data - The data to pass to the callback
       */
      emit(t2, ...e) {
        const i2 = this._subscribers.get(t2) ?? [], s = [];
        for (const r2 of i2)
          r2.cb(...e), r2.once && s.push(() => i2.splice(i2.indexOf(r2), 1));
        for (const r2 of s)
          r2();
      }
      prompt() {
        return new Promise((t2) => {
          if (this._abortSignal) {
            if (this._abortSignal.aborted)
              return this.state = "cancel", this.close(), t2(CANCEL_SYMBOL);
            this._abortSignal.addEventListener(
              "abort",
              () => {
                this.state = "cancel", this.close();
              },
              { once: true }
            );
          }
          this.rl = l__default.createInterface({
            input: this.input,
            tabSize: 2,
            prompt: "",
            escapeCodeTimeout: 50,
            terminal: true
          }), this.rl.prompt(), this.opts.initialUserInput !== void 0 && this._setUserInput(this.opts.initialUserInput, true), this.input.on("keypress", this.onKeypress), setRawMode(this.input, true), this.output.on("resize", this.render), this.render(), this.once("submit", () => {
            this.output.write(import_sisteransi.cursor.show), this.output.off("resize", this.render), setRawMode(this.input, false), t2(this.value);
          }), this.once("cancel", () => {
            this.output.write(import_sisteransi.cursor.show), this.output.off("resize", this.render), setRawMode(this.input, false), t2(CANCEL_SYMBOL);
          });
        });
      }
      _isActionKey(t2, e) {
        return t2 === "	";
      }
      _shouldSubmit(t2, e) {
        return true;
      }
      _setValue(t2) {
        this.value = t2, this.emit("value", this.value);
      }
      _setUserInput(t2, e) {
        this.userInput = t2 ?? "", this.emit("userInput", this.userInput), e && this._track && this.rl && (this.rl.write(this.userInput), this._cursor = this.rl.cursor);
      }
      _clearUserInput() {
        this.rl?.write(null, { ctrl: true, name: "u" }), this._setUserInput("");
      }
      async onKeypress(t2, e) {
        if (this.state !== "validating") {
          if (this._track && e.name !== "return" && (e.name && this._isActionKey(t2, e) && this.rl?.write(null, { ctrl: true, name: "h" }), this._cursor = this.rl?.cursor ?? 0, this._setUserInput(this.rl?.line)), this.state === "error" && (this.state = "active"), e?.name && (!this._track && settings2.aliases.has(e.name) && this.emit("cursor", settings2.aliases.get(e.name)), settings2.actions.has(e.name) && this.emit("cursor", e.name)), t2 && (t2.toLowerCase() === "y" || t2.toLowerCase() === "n") && this.emit("confirm", t2.toLowerCase() === "y"), this.emit("key", t2, e), e?.name === "return" && this._shouldSubmit(t2, e)) {
            if (this.opts.validate) {
              const i2 = runValidation(this.opts.validate, this.value);
              let s;
              i2 instanceof Promise ? (this.state = "validating", this.render(), s = await i2) : s = i2, s && (this.error = s instanceof Error ? s.message : s, this.state = "error", this.rl?.write(this.userInput));
            }
            this.state !== "error" && (this.state = "submit");
          }
          isActionKey([t2, e?.name, e?.sequence], "cancel") && (this.state = "cancel"), (this.state === "submit" || this.state === "cancel") && this.emit("finalize"), this.render(), (this.state === "submit" || this.state === "cancel") && this.close();
        }
      }
      close() {
        this.input.unpipe(), this.input.removeListener("keypress", this.onKeypress), this.output.write(`
`), setRawMode(this.input, false), this.rl?.close(), this.rl = void 0, this.emit(`${this.state}`, this.value), this.unsubscribe();
      }
      restoreCursor() {
        const t2 = wrapAnsi(this._prevFrame, process.stdout.columns, { hard: true, trim: false }).split(`
`).length - 1;
        this.output.write(import_sisteransi.cursor.move(-999, t2 * -1));
      }
      render() {
        const t2 = wrapAnsi(this._render(this) ?? "", process.stdout.columns, {
          hard: true,
          trim: false
        });
        if (t2 !== this._prevFrame) {
          if (this.state === "initial")
            this.output.write(import_sisteransi.cursor.hide);
          else {
            const e = diffLines(this._prevFrame, t2), i2 = getRows(this.output);
            if (this.restoreCursor(), e) {
              const s = Math.max(0, e.numLinesAfter - i2), r2 = Math.max(0, e.numLinesBefore - i2);
              let n3 = e.lines.find((o) => o >= s);
              if (n3 === void 0) {
                this._prevFrame = t2;
                return;
              }
              if (e.lines.length === 1) {
                this.output.write(import_sisteransi.cursor.move(0, n3 - r2)), this.output.write(import_sisteransi.erase.lines(1));
                const o = t2.split(`
`);
                this.output.write(o[n3]), this._prevFrame = t2, this.output.write(import_sisteransi.cursor.move(0, o.length - n3 - 1));
                return;
              } else if (e.lines.length > 1) {
                if (s < r2)
                  n3 = s;
                else {
                  const h2 = n3 - r2;
                  h2 > 0 && this.output.write(import_sisteransi.cursor.move(0, h2));
                }
                this.output.write(import_sisteransi.erase.down());
                const f = t2.split(`
`).slice(n3);
                this.output.write(f.join(`
`)), this._prevFrame = t2;
                return;
              }
            }
            this.output.write(import_sisteransi.erase.down());
          }
          this.output.write(t2), this.state === "initial" && (this.state = "active"), this._prevFrame = t2;
        }
      }
    };
    r = class extends y {
      get cursor() {
        return this.value ? 0 : 1;
      }
      get _value() {
        return this.cursor === 0;
      }
      constructor(t2) {
        super(t2, false), this.value = !!t2.initialValue, this.on("userInput", () => {
          this.value = this._value;
        }), this.on("confirm", (i2) => {
          this.output.write(import_sisteransi.cursor.move(0, -1)), this.value = i2, this.state = "submit", this.close();
        }), this.on("cursor", () => {
          this.value = !this.value;
        });
      }
    };
    a = class extends y {
      options;
      cursor = 0;
      get _value() {
        return this.options[this.cursor]?.value;
      }
      get _enabledOptions() {
        return this.options.filter((e) => e.disabled !== true);
      }
      toggleAll() {
        const e = this._enabledOptions, i2 = this.value !== void 0 && this.value.length === e.length;
        this.value = i2 ? [] : e.map((t2) => t2.value);
      }
      toggleInvert() {
        const e = this.value;
        if (!e)
          return;
        const i2 = this._enabledOptions.filter((t2) => !e.includes(t2.value));
        this.value = i2.map((t2) => t2.value);
      }
      toggleValue() {
        this.value === void 0 && (this.value = []);
        const e = this.value.includes(this._value);
        this.value = e ? this.value.filter((i2) => i2 !== this._value) : [...this.value, this._value];
      }
      constructor(e) {
        super(e, false), this.options = e.options, this.value = [...e.initialValues ?? []];
        const i2 = Math.max(
          this.options.findIndex(({ value: t2 }) => t2 === e.cursorAt),
          0
        );
        this.cursor = this.options[i2]?.disabled ? findCursor(i2, 1, this.options) : i2, this.on("key", (t2, l2) => {
          l2.name === "a" && this.toggleAll(), l2.name === "i" && this.toggleInvert();
        }), this.on("cursor", (t2) => {
          switch (t2) {
            case "left":
            case "up":
              this.cursor = findCursor(this.cursor, -1, this.options);
              break;
            case "down":
            case "right":
              this.cursor = findCursor(this.cursor, 1, this.options);
              break;
            case "space":
              this.toggleValue();
              break;
          }
        });
      }
    };
    n$1 = class n extends y {
      options;
      cursor = 0;
      get _selectedValue() {
        return this.options[this.cursor];
      }
      changeValue() {
        const e = this._selectedValue;
        this.value = e === void 0 ? void 0 : e.value;
      }
      constructor(e) {
        super(e, false), this.options = e.options;
        const o = this.options.findIndex(({ value: s }) => s === e.initialValue), t2 = o === -1 ? 0 : o;
        this.cursor = this.options[t2]?.disabled ? findCursor(t2, 1, this.options) : t2, this.changeValue(), this.on("cursor", (s) => {
          switch (s) {
            case "left":
            case "up":
              this.cursor = findCursor(this.cursor, -1, this.options);
              break;
            case "down":
            case "right":
              this.cursor = findCursor(this.cursor, 1, this.options);
              break;
          }
          this.changeValue();
        });
      }
    };
    n2 = class extends y {
      get userInputWithCursor() {
        if (this.state === "submit")
          return this.userInput;
        const t2 = this.userInput;
        if (this.cursor >= t2.length)
          return `${this.userInput}\u2588`;
        const r2 = t2.slice(0, this.cursor), s = t2.slice(this.cursor, this.cursor + 1), e = t2.slice(this.cursor + 1);
        return `${r2}${styleText("inverse", s)}${e}`;
      }
      get cursor() {
        return this._cursor;
      }
      constructor(t2) {
        super({
          ...t2,
          initialUserInput: t2.initialUserInput ?? t2.initialValue
        }), this.on("userInput", (r2) => {
          this._setValue(r2);
        }), this.on("finalize", () => {
          this.value || (this.value = t2.defaultValue), this.value === void 0 && (this.value = "");
        });
      }
    };
  }
});

// node_modules/@clack/prompts/dist/index.mjs
import { styleText as styleText2, stripVTControlCharacters } from "node:util";
import process$1 from "node:process";
function isUnicodeSupported() {
  if (process$1.platform !== "win32") {
    return process$1.env.TERM !== "linux";
  }
  return Boolean(process$1.env.CI) || Boolean(process$1.env.WT_SESSION) || Boolean(process$1.env.TERMINUS_SUBLIME) || process$1.env.ConEmuTask === "{cmd::Cmder}" || process$1.env.TERM_PROGRAM === "Terminus-Sublime" || process$1.env.TERM_PROGRAM === "vscode" || process$1.env.TERM === "xterm-256color" || process$1.env.TERM === "alacritty" || process$1.env.TERMINAL_EMULATOR === "JetBrains-JediTerm";
}
function formatInstructionFooter(o, e) {
  const r2 = [`${e ? `${styleText2("cyan", S_BAR)}  ` : ""}${o.join(" \u2022 ")}`];
  return e && r2.push(styleText2("cyan", S_BAR_END)), r2;
}
var import_sisteransi2, unicode, isCI, unicodeOr, S_STEP_ACTIVE, S_STEP_CANCEL, S_STEP_ERROR, S_STEP_SUBMIT, S_BAR_START, S_BAR, S_BAR_END, S_BAR_START_RIGHT, S_BAR_END_RIGHT, S_RADIO_ACTIVE, S_RADIO_INACTIVE, S_CHECKBOX_ACTIVE, S_CHECKBOX_SELECTED, S_CHECKBOX_INACTIVE, S_PASSWORD_MASK, S_BAR_H, S_CORNER_TOP_RIGHT, S_CONNECT_LEFT, S_CORNER_BOTTOM_RIGHT, S_CORNER_BOTTOM_LEFT, S_CORNER_TOP_LEFT, S_INFO, S_SUCCESS, S_WARN, S_ERROR, symbol2, symbolBar, I, limitOptions, confirm, MULTISELECT_INSTRUCTIONS, m, multiselect, log, intro, outro, W$1, C, note, W, spinner, u2, SELECT_INSTRUCTIONS, c, select, i, text3;
var init_dist4 = __esm({
  "node_modules/@clack/prompts/dist/index.mjs"() {
    init_dist3();
    init_dist3();
    init_main2();
    init_dist2();
    import_sisteransi2 = __toESM(require_src(), 1);
    unicode = isUnicodeSupported();
    isCI = () => process.env.CI === "true";
    unicodeOr = (o, e) => unicode ? o : e;
    S_STEP_ACTIVE = unicodeOr("\u25C6", "*");
    S_STEP_CANCEL = unicodeOr("\u25A0", "x");
    S_STEP_ERROR = unicodeOr("\u25B2", "x");
    S_STEP_SUBMIT = unicodeOr("\u25C7", "o");
    S_BAR_START = unicodeOr("\u250C", "T");
    S_BAR = unicodeOr("\u2502", "|");
    S_BAR_END = unicodeOr("\u2514", "\u2014");
    S_BAR_START_RIGHT = unicodeOr("\u2510", "T");
    S_BAR_END_RIGHT = unicodeOr("\u2518", "\u2014");
    S_RADIO_ACTIVE = unicodeOr("\u25CF", ">");
    S_RADIO_INACTIVE = unicodeOr("\u25CB", " ");
    S_CHECKBOX_ACTIVE = unicodeOr("\u25FB", "[\u2022]");
    S_CHECKBOX_SELECTED = unicodeOr("\u25FC", "[+]");
    S_CHECKBOX_INACTIVE = unicodeOr("\u25FB", "[ ]");
    S_PASSWORD_MASK = unicodeOr("\u25AA", "\u2022");
    S_BAR_H = unicodeOr("\u2500", "-");
    S_CORNER_TOP_RIGHT = unicodeOr("\u256E", "+");
    S_CONNECT_LEFT = unicodeOr("\u251C", "+");
    S_CORNER_BOTTOM_RIGHT = unicodeOr("\u256F", "+");
    S_CORNER_BOTTOM_LEFT = unicodeOr("\u2570", "+");
    S_CORNER_TOP_LEFT = unicodeOr("\u256D", "+");
    S_INFO = unicodeOr("\u25CF", "\u2022");
    S_SUCCESS = unicodeOr("\u25C6", "*");
    S_WARN = unicodeOr("\u25B2", "!");
    S_ERROR = unicodeOr("\u25A0", "x");
    symbol2 = (o) => {
      switch (o) {
        case "initial":
        case "active":
          return styleText2("cyan", S_STEP_ACTIVE);
        case "cancel":
          return styleText2("red", S_STEP_CANCEL);
        case "error":
          return styleText2("yellow", S_STEP_ERROR);
        case "submit":
          return styleText2("green", S_STEP_SUBMIT);
        case "validating":
          return styleText2("dim", S_STEP_ACTIVE);
      }
    };
    symbolBar = (o) => {
      switch (o) {
        case "initial":
        case "active":
          return styleText2("cyan", S_BAR);
        case "cancel":
          return styleText2("red", S_BAR);
        case "error":
          return styleText2("yellow", S_BAR);
        case "submit":
          return styleText2("green", S_BAR);
      }
    };
    I = (l2, e, w, p, b, C2 = false) => {
      let r2 = e, O = 0;
      if (C2)
        for (let i2 = p - 1; i2 >= w; i2--) {
          const m2 = l2[i2];
          if (m2 && (r2 -= m2.length), O++, r2 <= b) break;
        }
      else
        for (let i2 = w; i2 < p; i2++) {
          const m2 = l2[i2];
          if (m2 && (r2 -= m2.length), O++, r2 <= b) break;
        }
      return { lineCount: r2, removals: O };
    };
    limitOptions = ({
      cursor: l2,
      options: e,
      style: w,
      output: p = process.stdout,
      maxItems: b = Number.POSITIVE_INFINITY,
      columnPadding: C2 = 0,
      rowPadding: r2 = 4
    }) => {
      const i2 = getColumns(p) - C2, m2 = getRows(p), M = styleText2("dim", "..."), v = Math.max(m2 - r2, 0), a2 = Math.max(Math.min(b, v), 5);
      let f = 0;
      l2 >= a2 - 3 && (f = Math.max(
        Math.min(l2 - a2 + 3, e.length - a2),
        0
      ));
      let d = a2 < e.length && f > 0, c2 = a2 < e.length && f + a2 < e.length;
      const W2 = Math.min(
        f + a2,
        e.length
      ), s = [];
      let g = 0;
      d && g++, c2 && g++;
      const T = f + (d ? 1 : 0), y2 = W2 - (c2 ? 1 : 0);
      for (let t2 = T; t2 < y2; t2++) {
        const n3 = e[t2], o = n3 ? w(n3, t2 === l2) : "", h2 = wrapAnsi(o, i2, {
          hard: true,
          trim: false
        }).split(`
`);
        s.push(h2), g += h2.length;
      }
      if (g > v) {
        let t2 = 0, n3 = 0, o = g;
        const h2 = l2 - T;
        let u3 = v;
        const L = () => I(s, o, 0, h2, u3), E = () => I(
          s,
          o,
          h2 + 1,
          s.length,
          u3,
          true
        );
        d ? ({ lineCount: o, removals: t2 } = L(), o > u3 && (c2 || (u3 -= 1), { lineCount: o, removals: n3 } = E())) : (c2 || (u3 -= 1), { lineCount: o, removals: n3 } = E(), o > u3 && (u3 -= 1, { lineCount: o, removals: t2 } = L())), t2 > 0 && (d = true, s.splice(0, t2)), n3 > 0 && (c2 = true, s.splice(s.length - n3, n3));
      }
      const x = [];
      d && x.push(M);
      for (const t2 of s)
        for (const n3 of t2)
          x.push(n3);
      return c2 && x.push(M), x;
    };
    confirm = (e) => {
      const a2 = e.active ?? "Yes", o = e.inactive ?? "No";
      return new r({
        active: a2,
        inactive: o,
        signal: e.signal,
        input: e.input,
        output: e.output,
        initialValue: e.initialValue ?? true,
        render() {
          const i2 = e.withGuide ?? settings2.withGuide, u3 = `${symbol2(this.state)}  `, l2 = i2 ? `${styleText2("gray", S_BAR)}  ` : "", f = wrapTextWithPrefix(
            e.output,
            e.message,
            l2,
            u3
          ), s = `${i2 ? `${styleText2("gray", S_BAR)}
` : ""}${f}
`, c2 = this.value ? a2 : o;
          switch (this.state) {
            case "submit": {
              const r2 = i2 ? `${styleText2("gray", S_BAR)}  ` : "";
              return `${s}${r2}${styleText2("dim", c2)}`;
            }
            case "cancel": {
              const r2 = i2 ? `${styleText2("gray", S_BAR)}  ` : "";
              return `${s}${r2}${styleText2(["strikethrough", "dim"], c2)}${i2 ? `
${styleText2("gray", S_BAR)}` : ""}`;
            }
            default: {
              const r2 = i2 ? `${styleText2("cyan", S_BAR)}  ` : "", g = i2 ? styleText2("cyan", S_BAR_END) : "";
              return `${s}${r2}${this.value ? `${styleText2("green", S_RADIO_ACTIVE)} ${a2}` : `${styleText2("dim", S_RADIO_INACTIVE)} ${styleText2("dim", a2)}`}${e.vertical ? i2 ? `
${styleText2("cyan", S_BAR)}  ` : `
` : ` ${styleText2("dim", "/")} `}${this.value ? `${styleText2("dim", S_RADIO_INACTIVE)} ${styleText2("dim", o)}` : `${styleText2("green", S_RADIO_ACTIVE)} ${o}`}
${g}
`;
            }
          }
        }
      }).prompt();
    };
    MULTISELECT_INSTRUCTIONS = [
      `${styleText2("dim", "\u2191/\u2193")} to navigate`,
      `${styleText2("dim", "Space:")} select`,
      `${styleText2("dim", "Enter:")} confirm`
    ];
    m = (i2, u3) => i2.split(`
`).map((d) => u3(d)).join(`
`);
    multiselect = (i2) => {
      const u3 = (t2, a2) => {
        const r2 = t2.label ?? String(t2.value);
        return a2 === "disabled" ? `${styleText2("gray", S_CHECKBOX_INACTIVE)} ${m(r2, (o) => styleText2(["strikethrough", "gray"], o))}${t2.hint ? ` ${styleText2("dim", `(${t2.hint ?? "disabled"})`)}` : ""}` : a2 === "active" ? `${styleText2("cyan", S_CHECKBOX_ACTIVE)} ${r2}${t2.hint ? ` ${styleText2("dim", `(${t2.hint})`)}` : ""}` : a2 === "selected" ? `${styleText2("green", S_CHECKBOX_SELECTED)} ${m(r2, (o) => styleText2("dim", o))}${t2.hint ? ` ${styleText2("dim", `(${t2.hint})`)}` : ""}` : a2 === "cancelled" ? `${m(r2, (o) => styleText2(["strikethrough", "dim"], o))}` : a2 === "active-selected" ? `${styleText2("green", S_CHECKBOX_SELECTED)} ${r2}${t2.hint ? ` ${styleText2("dim", `(${t2.hint})`)}` : ""}` : a2 === "submitted" ? `${m(r2, (o) => styleText2("dim", o))}` : `${styleText2("dim", S_CHECKBOX_INACTIVE)} ${m(r2, (o) => styleText2("dim", o))}`;
      }, d = i2.required ?? true, x = i2.showInstructions ?? true;
      return new a({
        options: i2.options,
        signal: i2.signal,
        input: i2.input,
        output: i2.output,
        initialValues: i2.initialValues,
        required: d,
        cursorAt: i2.cursorAt,
        validate(t2) {
          if (d && (t2 === void 0 || t2.length === 0))
            return `Please select at least one option.
${styleText2(
              "reset",
              styleText2(
                "dim",
                `Press ${styleText2(["gray", "bgWhite", "inverse"], " space ")} to select, ${styleText2(
                  "gray",
                  styleText2("bgWhite", styleText2("inverse", " enter "))
                )} to submit`
              )
            )}`;
        },
        render() {
          const t2 = i2.withGuide ?? settings2.withGuide, a2 = wrapTextWithPrefix(
            i2.output,
            i2.message,
            t2 ? `${symbolBar(this.state)}  ` : "",
            `${symbol2(this.state)}  `
          ), r2 = `${t2 ? `${styleText2("gray", S_BAR)}
` : ""}${a2}
`, o = this.value ?? [], g = (n3, l2) => {
            if (n3.disabled)
              return u3(n3, "disabled");
            const s = o.includes(n3.value);
            return l2 && s ? u3(n3, "active-selected") : s ? u3(n3, "selected") : u3(n3, l2 ? "active" : "inactive");
          };
          switch (this.state) {
            case "submit": {
              const n3 = this.options.filter(({ value: s }) => o.includes(s)).map((s) => u3(s, "submitted")).join(styleText2("dim", ", ")) || styleText2("dim", "none"), l2 = wrapTextWithPrefix(
                i2.output,
                n3,
                t2 ? `${styleText2("gray", S_BAR)}  ` : ""
              );
              return `${r2}${l2}`;
            }
            case "cancel": {
              const n3 = this.options.filter(({ value: s }) => o.includes(s)).map((s) => u3(s, "cancelled")).join(styleText2("dim", ", "));
              if (n3.trim() === "")
                return `${r2}${styleText2("gray", S_BAR)}`;
              const l2 = wrapTextWithPrefix(
                i2.output,
                n3,
                t2 ? `${styleText2("gray", S_BAR)}  ` : ""
              );
              return `${r2}${l2}${t2 ? `
${styleText2("gray", S_BAR)}` : ""}`;
            }
            case "error": {
              const n3 = t2 ? `${styleText2("yellow", S_BAR)}  ` : "", l2 = this.error.split(`
`).map(
                ($, v) => v === 0 ? `${t2 ? `${styleText2("yellow", S_BAR_END)}  ` : ""}${styleText2("yellow", $)}` : `   ${$}`
              ).join(`
`), s = r2.split(`
`).length, h2 = l2.split(`
`).length + 1;
              return `${r2}${n3}${limitOptions({
                output: i2.output,
                options: this.options,
                cursor: this.cursor,
                maxItems: i2.maxItems,
                columnPadding: n3.length,
                rowPadding: s + h2,
                style: g
              }).join(`
${n3}`)}
${l2}
`;
            }
            default: {
              const n3 = t2 ? `${styleText2("cyan", S_BAR)}  ` : "", l2 = r2.split(`
`).length, s = x ? formatInstructionFooter(MULTISELECT_INSTRUCTIONS, t2) : t2 ? [styleText2("cyan", S_BAR_END)] : [], h2 = s.join(`
`), $ = s.length + 1;
              return `${r2}${n3}${limitOptions({
                output: i2.output,
                options: this.options,
                cursor: this.cursor,
                maxItems: i2.maxItems,
                columnPadding: n3.length,
                rowPadding: l2 + $,
                style: g
              }).join(`
${n3}`)}
${h2}
`;
            }
          }
        }
      }).prompt();
    };
    log = {
      message: (s = [], {
        symbol: e = styleText2("gray", S_BAR),
        secondarySymbol: r2 = styleText2("gray", S_BAR),
        output: m2 = process.stdout,
        spacing: l2 = 1,
        withGuide: c2
      } = {}) => {
        const t2 = [], o = c2 ?? settings2.withGuide, f = o ? r2 : "", O = o ? `${e}  ` : "", u3 = o ? `${r2}  ` : "";
        for (let i2 = 0; i2 < l2; i2++)
          t2.push(f);
        const g = Array.isArray(s) ? s : s.split(`
`);
        if (g.length > 0) {
          const [i2, ...y2] = g;
          i2.length > 0 ? t2.push(`${O}${i2}`) : t2.push(o ? e : "");
          for (const p of y2)
            p.length > 0 ? t2.push(`${u3}${p}`) : t2.push(o ? r2 : "");
        }
        m2.write(`${t2.join(`
`)}
`);
      },
      info: (s, e) => {
        log.message(s, { ...e, symbol: styleText2("blue", S_INFO) });
      },
      success: (s, e) => {
        log.message(s, { ...e, symbol: styleText2("green", S_SUCCESS) });
      },
      step: (s, e) => {
        log.message(s, { ...e, symbol: styleText2("green", S_STEP_SUBMIT) });
      },
      warn: (s, e) => {
        log.message(s, { ...e, symbol: styleText2("yellow", S_WARN) });
      },
      /** alias for `log.warn()`. */
      warning: (s, e) => {
        log.warn(s, e);
      },
      error: (s, e) => {
        log.message(s, { ...e, symbol: styleText2("red", S_ERROR) });
      }
    };
    intro = (o = "", t2) => {
      const i2 = t2?.output ?? process.stdout, e = t2?.withGuide ?? settings2.withGuide ? `${styleText2("gray", S_BAR_START)}  ` : "";
      i2.write(`${e}${o}
`);
    };
    outro = (o = "", t2) => {
      const i2 = t2?.output ?? process.stdout, e = t2?.withGuide ?? settings2.withGuide ? `${styleText2("gray", S_BAR)}
${styleText2("gray", S_BAR_END)}  ` : "";
      i2.write(`${e}${o}

`);
    };
    W$1 = (o) => o;
    C = (o, e, s) => {
      const a2 = {
        hard: true,
        trim: false
      }, i2 = wrapAnsi(o, e, a2).split(`
`), c2 = i2.reduce((n3, t2) => Math.max(dist_default2(t2), n3), 0), u3 = i2.map(s).reduce((n3, t2) => Math.max(dist_default2(t2), n3), 0), g = e - (u3 - c2);
      return wrapAnsi(o, g, a2);
    };
    note = (o = "", e = "", s) => {
      const a2 = s?.output ?? process$1.stdout, i2 = s?.withGuide ?? settings2.withGuide, c2 = s?.format ?? W$1, g = ["", ...C(o, getColumns(a2) - 6, c2).split(`
`).map(c2), ""], n3 = dist_default2(e), t2 = Math.max(
        g.reduce((m2, F) => {
          const O = dist_default2(F);
          return O > m2 ? O : m2;
        }, 0),
        n3
      ) + 2, h2 = g.map(
        (m2) => `${styleText2("gray", S_BAR)}  ${m2}${" ".repeat(t2 - dist_default2(m2))}${styleText2("gray", S_BAR)}`
      ).join(`
`), T = i2 ? `${styleText2("gray", S_BAR)}
` : "", l$1 = i2 ? S_CONNECT_LEFT : S_CORNER_BOTTOM_LEFT;
      a2.write(
        `${T}${styleText2("green", S_STEP_SUBMIT)}  ${styleText2("reset", e)} ${styleText2(
          "gray",
          S_BAR_H.repeat(Math.max(t2 - n3 - 1, 1)) + S_CORNER_TOP_RIGHT
        )}
${h2}
${styleText2("gray", l$1 + S_BAR_H.repeat(t2 + 2) + S_CORNER_BOTTOM_RIGHT)}
`
      );
    };
    W = (l2) => styleText2("magenta", l2);
    spinner = ({
      indicator: l2 = "dots",
      onCancel: h2,
      output: n3 = process.stdout,
      cancelMessage: G,
      errorMessage: O,
      frames: E = unicode ? ["\u25D2", "\u25D0", "\u25D3", "\u25D1"] : ["\u2022", "o", "O", "0"],
      delay: F = unicode ? 80 : 120,
      signal: m2,
      ...I2
    } = {}) => {
      const u3 = isCI();
      let M, T, d = false, S = false, s = "", p, w = performance.now();
      const x = getColumns(n3), k = I2?.styleFrame ?? W, g = (e) => {
        const r2 = e > 1 ? O ?? settings2.messages.error : G ?? settings2.messages.cancel;
        S = e === 1, d && (a2(r2, e), S && typeof h2 == "function" && h2());
      }, f = () => g(2), i2 = () => g(1), A = () => {
        process.on("uncaughtExceptionMonitor", f), process.on("unhandledRejection", f), process.on("SIGINT", i2), process.on("SIGTERM", i2), process.on("exit", g), m2 && m2.addEventListener("abort", i2);
      }, H = () => {
        process.removeListener("uncaughtExceptionMonitor", f), process.removeListener("unhandledRejection", f), process.removeListener("SIGINT", i2), process.removeListener("SIGTERM", i2), process.removeListener("exit", g), m2 && m2.removeEventListener("abort", i2);
      }, y2 = () => {
        if (p === void 0) return;
        u3 && n3.write(`
`);
        const r2 = wrapAnsi(p, x, {
          hard: true,
          trim: false
        }).split(`
`);
        r2.length > 1 && n3.write(import_sisteransi2.cursor.up(r2.length - 1)), n3.write(import_sisteransi2.cursor.to(0)), n3.write(import_sisteransi2.erase.down());
      }, C2 = (e) => e.replace(/\.+$/, ""), _ = (e) => {
        const r2 = (performance.now() - e) / 1e3, t2 = Math.floor(r2 / 60), o = Math.floor(r2 % 60);
        return t2 > 0 ? `[${t2}m ${o}s]` : `[${o}s]`;
      }, N = I2.withGuide ?? settings2.withGuide, P = (e = "") => {
        d = true, M = block({ output: n3 }), s = C2(e), w = performance.now(), N && n3.write(`${styleText2("gray", S_BAR)}
`);
        let r2 = 0, t2 = 0;
        A(), T = setInterval(() => {
          if (u3 && s === p)
            return;
          y2(), p = s;
          const o = k(E[r2]);
          let v;
          if (u3)
            v = `${o}  ${s}...`;
          else if (l2 === "timer")
            v = `${o}  ${s} ${_(w)}`;
          else {
            const B = ".".repeat(Math.floor(t2)).slice(0, 3);
            v = `${o}  ${s}${B}`;
          }
          const j = wrapAnsi(v, x, {
            hard: true,
            trim: false
          });
          n3.write(j), r2 = r2 + 1 < E.length ? r2 + 1 : 0, t2 = t2 < 4 ? t2 + 0.125 : 0;
        }, F);
      }, a2 = (e = "", r2 = 0, t2 = false) => {
        if (!d) return;
        d = false, clearInterval(T), y2();
        const o = r2 === 0 ? styleText2("green", S_STEP_SUBMIT) : r2 === 1 ? styleText2("red", S_STEP_CANCEL) : styleText2("red", S_STEP_ERROR);
        s = e ?? s, t2 || (l2 === "timer" ? n3.write(`${o}  ${s} ${_(w)}
`) : n3.write(`${o}  ${s}
`)), H(), M();
      };
      return {
        start: P,
        stop: (e = "") => a2(e, 0),
        message: (e = "") => {
          s = C2(e ?? s);
        },
        cancel: (e = "") => a2(e, 1),
        error: (e = "") => a2(e, 2),
        clear: () => a2("", 0, true),
        get isCancelled() {
          return S;
        }
      };
    };
    u2 = {
      light: unicodeOr("\u2500", "-"),
      heavy: unicodeOr("\u2501", "="),
      block: unicodeOr("\u2588", "#")
    };
    SELECT_INSTRUCTIONS = [
      `${styleText2("dim", "\u2191/\u2193")} to navigate`,
      `${styleText2("dim", "Enter:")} confirm`
    ];
    c = (t2, o) => t2.includes(`
`) ? t2.split(`
`).map((d) => o(d)).join(`
`) : o(t2);
    select = (t2) => {
      const o = (n3, m2) => {
        if (n3 === void 0)
          return "";
        const s = n3.label ?? String(n3.value);
        switch (m2) {
          case "disabled":
            return `${styleText2("gray", S_RADIO_INACTIVE)} ${c(s, (i2) => styleText2("gray", i2))}${n3.hint ? ` ${styleText2("dim", `(${n3.hint ?? "disabled"})`)}` : ""}`;
          case "selected":
            return `${c(s, (i2) => styleText2("dim", i2))}`;
          case "active":
            return `${styleText2("green", S_RADIO_ACTIVE)} ${s}${n3.hint ? ` ${styleText2("dim", `(${n3.hint})`)}` : ""}`;
          case "cancelled":
            return `${c(s, (i2) => styleText2(["strikethrough", "dim"], i2))}`;
          default:
            return `${styleText2("dim", S_RADIO_INACTIVE)} ${c(s, (i2) => styleText2("dim", i2))}`;
        }
      }, d = t2.showInstructions ?? true;
      return new n$1({
        options: t2.options,
        signal: t2.signal,
        input: t2.input,
        output: t2.output,
        initialValue: t2.initialValue,
        render() {
          const n3 = t2.withGuide ?? settings2.withGuide, m2 = `${symbol2(this.state)}  `, s = `${symbolBar(this.state)}  `, i2 = wrapTextWithPrefix(
            t2.output,
            t2.message,
            s,
            m2
          ), u3 = `${n3 ? `${styleText2("gray", S_BAR)}
` : ""}${i2}
`;
          switch (this.state) {
            case "submit": {
              const r2 = n3 ? `${styleText2("gray", S_BAR)}  ` : "", a2 = wrapTextWithPrefix(
                t2.output,
                o(this.options[this.cursor], "selected"),
                r2
              );
              return `${u3}${a2}`;
            }
            case "cancel": {
              const r2 = n3 ? `${styleText2("gray", S_BAR)}  ` : "", a2 = wrapTextWithPrefix(
                t2.output,
                o(this.options[this.cursor], "cancelled"),
                r2
              );
              return `${u3}${a2}${n3 ? `
${styleText2("gray", S_BAR)}` : ""}`;
            }
            default: {
              const r2 = n3 ? `${styleText2("cyan", S_BAR)}  ` : "", a2 = u3.split(`
`).length, p = d ? formatInstructionFooter(SELECT_INSTRUCTIONS, n3) : n3 ? [styleText2("cyan", S_BAR_END)] : [], f = p.join(`
`), b = p.length + 1;
              return `${u3}${r2}${limitOptions({
                output: t2.output,
                cursor: this.cursor,
                options: this.options,
                maxItems: t2.maxItems,
                columnPadding: r2.length,
                rowPadding: a2 + b,
                style: (g, x) => o(g, g.disabled ? "disabled" : x ? "active" : "inactive")
              }).join(`
${r2}`)}
${f}
`;
            }
          }
        }
      }).prompt();
    };
    i = `${styleText2("gray", S_BAR)}  `;
    text3 = (t2) => new n2({
      validate: t2.validate,
      placeholder: t2.placeholder,
      defaultValue: t2.defaultValue,
      initialValue: t2.initialValue,
      output: t2.output,
      signal: t2.signal,
      input: t2.input,
      render() {
        const r2 = t2?.withGuide ?? settings2.withGuide, l2 = `${`${r2 ? `${styleText2("gray", S_BAR)}
` : ""}${symbol2(this.state)}  `}${t2.message}
`, d = t2.placeholder && t2.placeholder.length > 0 ? (
          // biome-ignore lint/style/noNonNullAssertion: guarded by placeholder.length > 0
          styleText2("inverse", t2.placeholder[0]) + styleText2("dim", t2.placeholder.slice(1))
        ) : styleText2(["inverse", "hidden"], "_"), o = this.userInput ? this.userInputWithCursor : d, s = this.value ?? "";
        switch (this.state) {
          case "validating": {
            const n3 = r2 ? `${styleText2("cyan", S_BAR)}  ` : "", i2 = r2 ? styleText2("cyan", S_BAR_END) : "", c2 = styleText2("dim", o), $ = styleText2("dim", "Validating...");
            return `${l2}${n3}${c2}
${i2}  ${$}
`;
          }
          case "error": {
            const n3 = this.error ? `  ${styleText2("yellow", this.error)}` : "", i2 = r2 ? `${styleText2("yellow", S_BAR)}  ` : "", c2 = r2 ? styleText2("yellow", S_BAR_END) : "";
            return `${l2.trim()}
${i2}${o}
${c2}${n3}
`;
          }
          case "submit": {
            const n3 = s ? `${r2 ? "  " : ""}${styleText2("dim", s)}` : "", i2 = r2 ? styleText2("gray", S_BAR) : "";
            return `${l2}${i2}${n3}`;
          }
          case "cancel": {
            const n3 = s ? `  ${styleText2(["strikethrough", "dim"], s)}` : "", i2 = r2 ? styleText2("gray", S_BAR) : "";
            return `${l2}${i2}${n3}${s.trim() ? `
${i2}` : ""}`;
          }
          default: {
            const n3 = r2 ? `${styleText2("cyan", S_BAR)}  ` : "", i2 = r2 ? styleText2("cyan", S_BAR_END) : "";
            return `${l2}${n3}${o}
${i2}
`;
          }
        }
      }
    }).prompt();
  }
});

// src/prompter-clack.ts
var prompter_clack_exports = {};
__export(prompter_clack_exports, {
  clackPrompter: () => clackPrompter
});
function wrap(value) {
  return isCancel(value) ? CANCEL : value;
}
function clackPrompter() {
  return {
    intro: (title) => intro(title),
    outro: (message) => outro(message),
    note: (body, title) => note(body, title),
    step: (i2, n3, title) => log.step(`Step ${i2} of ${n3} \xB7 ${title}`),
    spinner: () => spinner(),
    confirm: async (o) => wrap(await confirm({ message: o.message, initialValue: o.initial })),
    select: async (o) => wrap(
      await select({
        message: o.message,
        options: o.options,
        initialValue: o.initial
      })
    ),
    text: async (o) => wrap(await text3({ message: o.message, initialValue: o.initial, validate: o.validate })),
    multiselect: async (o) => wrap(
      await multiselect({
        message: o.message,
        options: o.options,
        initialValues: o.initial,
        required: false
      })
    ),
    isCancel: (value) => value === CANCEL || isCancel(value)
  };
}
var init_prompter_clack = __esm({
  "src/prompter-clack.ts"() {
    init_dist4();
    init_types();
  }
});

// src/run.ts
var run_exports = {};
__export(run_exports, {
  main: () => main2
});
import { existsSync as existsSync40, readdirSync as readdirSync26, readFileSync as readFileSync40 } from "node:fs";
import { join as join71 } from "node:path";
function pickProfile(options, activeBefore, ready3, profiles, names, readOnly = false) {
  if (options.profile && options.profile !== "auto") {
    if (!names.includes(options.profile)) {
      throw new SetupError(`unknown profile '${options.profile}'. available: ${names.join(", ")}`);
    }
    return { name: options.profile, reason: "requested with --profile", provisional: false, source: "flag" };
  }
  if (options.profile !== "auto" && activeBefore && names.includes(activeBefore)) {
    return { name: activeBefore, reason: "keeping your active profile", provisional: false, source: "active" };
  }
  if (readOnly) {
    return { name: "balanced", reason: "provisional: the real install picks by logged-in providers", provisional: false, source: "chooser" };
  }
  return chooseProfile(ready3, profiles);
}
function requiredToolErrors(ctx, detection, options, guided) {
  const needed = ["python3", ...options.skipNpm ? [] : ["npm"]];
  const errors = needed.filter((tool) => !toolPath(detection, tool)).map((tool) => `${tool} is required but was not found on PATH; install it with: ${installCommand(ctx, tool)}`);
  const python2 = detection.tools.find((tool) => tool.name === "python3");
  if (!python2?.path) return errors;
  const check3 = pythonVersionCheck(ctx, python2.version);
  if (check3.status !== "ok" && !options.json) ctx.err(`warning: ${check3.detail}; install it with: ${check3.fix}`);
  if (check3.status === "ok" && !options.json && !guided) ctx.out(`\u2713 ${/^Python \d+\.\d+/.exec(check3.detail)?.[0] ?? check3.detail}`);
  return errors;
}
function extraRows(ctx, options, saved2, detection, manifest) {
  const flags = flagMap(options);
  return (root) => {
    const detected = detectDefaults(ctx, detection, root);
    const initial = resolveComponents({ flags, saved: manifest?.components, existingInstall: Boolean(manifest), current: currentState(ctx), detected, interactive: true });
    return COMPONENTS.map((def) => {
      const why = available(def.id, ctx);
      return {
        id: def.id,
        label: def.label,
        hint: hintFor(def, initial[def.id].on, initial[def.id].source),
        initial: initial[def.id].on,
        unavailable: why === true ? void 0 : why,
        fixed: def.id in flags
      };
    });
  };
}
function savedPreapproval(ctx) {
  return preapprovalDefault(join71(ctx.home, ".local/share/pi-setup/lanes/templates"));
}
function resolveAll(ctx, options, detection, saved2, answers, manifest, prompted = false) {
  const piDir = join71(ctx.home, ".pi", "agent");
  const settings3 = resolveSettings({
    flagUser: answers.user ?? options.user,
    flagRoot: answers.root ?? options.reposRoot,
    saved: saved2,
    detectedUser: detection.github.login,
    scanRoot: prompted ? detection.candidates[0]?.path : void 0,
    home: ctx.home,
    repoDir: ctx.repoDir,
    readOnly: options.dryRun || options.plan
  });
  if (answers.user) settings3.userSource = answers.user === savedString2(saved2, "githubUser") ? "saved" : "prompt";
  if (answers.root) settings3.rootSource = "prompt";
  const names = profileNames(ctx.repoDir);
  const profiles = loadProfiles(ctx.repoDir);
  const activeBefore = readActive(piDir);
  const ready3 = readyProviders(detection);
  const asked = answers.profile ? { ...options, profile: answers.profile } : options;
  const picked = pickProfile(asked, activeBefore, ready3, profiles, names, options.dryRun || options.plan);
  const choice = answers.profile ? { name: picked.name, reason: "you picked it", provisional: false, source: "prompt" } : picked;
  const profile3 = profiles.find((p) => p.name === choice.name);
  const components = resolveComponents({
    flags: flagMap(options),
    answers: answers.components,
    saved: manifest?.components,
    existingInstall: Boolean(manifest),
    current: currentState(ctx),
    detected: detectDefaults(ctx, detection, settings3.reposRoot),
    interactive: Boolean(answers.components) || isInteractive(options, ctx.env, ctx.stdinTTY, ctx.stdoutTTY)
  });
  const componentNotes = [];
  const notes = [];
  for (const def of COMPONENTS) {
    const why = available(def.id, ctx);
    if (why === true) continue;
    if (components[def.id].on && components[def.id].source === "flag") notes.push(`warning: ${def.label} is not available here (${why})`);
    components[def.id] = { on: false, source: components[def.id].source };
  }
  const on = Object.fromEntries(Object.entries(components).map(([id, c2]) => [id, c2.on]));
  const built = reconcile(
    buildPlan({
      repoDir: ctx.repoDir,
      home: ctx.home,
      settings: settings3,
      overlay: overlayFor(ctx.repoDir, choice.name, settings3),
      components: on,
      which: ctx.which,
      notes,
      preapproveMcp: savedPreapproval(ctx) || options.preapproveMcp || answers.preapproveMcp === true,
      drop: on.web === false ? (manifest?.json[".pi/agent/settings.json"]?.ops ?? []).filter(isWebPackageOp) : [],
      activate: COMPONENTS.map((c2) => c2.id).filter((id) => on[id] && !wasOn(manifest, currentState(ctx), id))
    }),
    manifest,
    ctx.home
  );
  const { conflicts: conflicts2 } = built;
  const serviceOn = Object.fromEntries(Object.entries(on).filter(([id]) => isService(id)));
  const services = planServices(ctx, manifest, serviceOn);
  const actions = [...built.actions, ...services.actions];
  const records = { ...services.records };
  for (const def of COMPONENTS.filter((c2) => !c2.service)) records[def.id] = { on: on[def.id] };
  componentNotes.push(...notes, ...services.notes);
  if (on.codescene) componentNotes.push(...codesceneNotes(ctx));
  const kimi = options.dryRun || options.plan ? void 0 : kimiNote(profile3, ready3);
  const warnings = [
    ...settings3.warnings,
    ...componentNotes.filter((n3) => n3.startsWith("warning:")).map((n3) => n3.slice(9)),
    ...detection.warnings,
    ...pinWarnings(pinnedModels(join71(profilesDir(ctx.repoDir), choice.name)), ready3, detection.catalog),
    ...kimi ? [kimi] : []
  ];
  return { settings: settings3, choice, actions, warnings, profile: profile3, ready: ready3, activeBefore, piDir, npm: needsNpm(actions, piDir, manifest, options.reinstallNpm), conflicts: conflicts2, components, records, componentNotes: componentNotes.filter((n3) => !n3.startsWith("warning:")) };
}
function jsonReport(r2, detection, exitCode) {
  return JSON.stringify({
    settings: { ...r2.settings },
    detection: { ...detection, catalog: detection.catalog ? [...detection.catalog].sort() : null },
    profile: { name: r2.choice.name, reason: r2.choice.reason, provisional: r2.choice.provisional, source: r2.choice.source },
    actions: r2.actions.filter((a2) => a2.op !== "adopt").map((a2) => ({ op: a2.op, path: a2.path })),
    warnings: r2.warnings,
    exitCode
  });
}
async function main2(argv, baseCtx, injected) {
  const parsed = parseArgs(argv, baseCtx.cwd);
  if (!parsed.ok) {
    baseCtx.err(parsed.error);
    return (argv[0] === "install" ? argv[1] : argv[0]) === "doctor" ? 2 : 1;
  }
  const options = parsed.options;
  if (options.help) {
    baseCtx.out(USAGE);
    return 0;
  }
  const interactive = isInteractive(options, baseCtx.env, baseCtx.stdinTTY, baseCtx.stdoutTTY);
  const ctx = { ...baseCtx, noLaunchd: options.noLaunchd, out: options.json ? baseCtx.err : baseCtx.out };
  let prompter = injected;
  if (interactive && !prompter) prompter = (await Promise.resolve().then(() => (init_prompter_clack(), prompter_clack_exports))).clackPrompter();
  try {
    if (options.command !== "install") return await runCommand2(ctx, options, interactive ? prompter : void 0, baseCtx);
    return await execute(ctx, options, interactive ? prompter : void 0, baseCtx);
  } catch (error) {
    if (!(error instanceof SetupError)) throw error;
    ctx.err(error.message.startsWith("pi-setup:") || error.message.startsWith("Missing value") ? error.message : `pi-setup: ${error.message}`);
    return options.command === "doctor" ? 2 : 1;
  }
}
async function runCommand2(ctx, options, prompter, baseCtx) {
  if (options.command === "report") return runReport(ctx, options);
  if (options.command === "lanes") return runLanesFlow(ctx, options, prompter);
  if (options.command === "doctor") return runDoctor(ctx, options, baseCtx, prompter);
  if (options.command === "uninstall") return runUninstall(ctx, options, prompter);
  if (options.command === "update") return runUpdate(ctx, options, prompter);
  return backupsCommand(ctx, options.sub, options.keep, options.dryRun);
}
function offComponents(ctx, r2, manifest) {
  return COMPONENTS.map((c2) => c2.id).filter((id) => !r2.components[id].on && wasOn(manifest, currentState(ctx), id));
}
function hasChanges(ctx, options, r2, manifest) {
  return r2.actions.some((a2) => a2.op === "keep" ? a2.write : a2.op !== "adopt" && a2.op !== "chmod-x") || offComponents(ctx, r2, manifest).length > 0 || r2.npm && !options.skipNpm;
}
function summarize(r2, detection, options, guided) {
  const readOnly = options.dryRun || options.plan;
  return summaryLines({ ...r2, detection, kimi: readOnly ? void 0 : kimiNote(r2.profile, r2.ready), skipNpm: options.skipNpm, probed: !readOnly, withDetection: !guided, components: r2.components, componentNotes: r2.componentNotes });
}
function addToolWarnings(r2, detection, toolErrors, ctx) {
  r2.warnings.push(...toolErrors);
  if (!toolPath(detection, "pi")) r2.warnings.push(`pi was not found on PATH; install it with: ${installCommand(ctx, "pi")}`);
}
async function guidedResolution({ ctx, options, detection, saved: saved2, manifest, p, toolErrors }) {
  const profiles = loadProfiles(ctx.repoDir);
  const activeBefore = readActive(join71(ctx.home, ".pi/agent"));
  const initial = pickProfile(options, activeBefore, readyProviders(detection), profiles, profileNames(ctx.repoDir));
  let resolved;
  const result3 = await runRails(p, {
    options,
    saved: saved2,
    detection,
    profiles,
    initial,
    home: ctx.home,
    repoDir: ctx.repoDir,
    installed: Boolean(manifest),
    activeProfile: activeBefore,
    probe: (id) => probeProvider(ctx, id),
    which: ctx.which,
    readOnly: options.dryRun || options.plan,
    extras: extraRows(ctx, options, saved2, detection, manifest),
    preapproveMcp: savedPreapproval(ctx),
    pathLine: pathEditLine(ctx),
    pathDefault: PATH_EDIT_DEFAULT || options.editShellProfile,
    review: (answers) => {
      const r2 = resolveAll(ctx, options, detection, saved2, answers, manifest, true);
      addToolWarnings(r2, detection, toolErrors, ctx);
      resolved = r2;
      return {
        summary: () => summarize(r2, detection, options, true),
        files: () => r2.actions.map(describe).filter((line) => line !== void 0),
        changes: hasChanges(ctx, options, r2, manifest),
        conflicts: r2.conflicts.length,
        decideConflicts: async () => {
          const takes = await resolveConflicts(p, r2.conflicts, (c2) => diffText(ctx, c2));
          if (takes === CANCEL) return false;
          r2.actions = applyTakes(r2.actions, takes);
          return true;
        }
      };
    }
  });
  return result3 === CANCEL ? CANCEL : { r: resolved, editPath: result3.editPath };
}
async function execute(ctx, options, prompter, baseCtx) {
  const piDir = join71(ctx.home, ".pi", "agent");
  const saved2 = readSettings(join71(piDir, "user.json"));
  const manifest = readManifest(piDir);
  const readOnly = options.dryRun || options.plan;
  const names = profileNames(ctx.repoDir);
  if (options.profile && options.profile !== "auto" && !names.includes(options.profile)) {
    throw new SetupError(`unknown profile '${options.profile}'. available: ${names.join(", ")}`);
  }
  prompter?.intro("pi-setup");
  const fresh3 = !manifest && !existsSync40(piDir);
  const required = ["gh", "jq", "rg", "fd", "python3", "git", ...options.skipNpm ? [] : ["npm"]];
  await ensurePrereqs(ctx, options, prompter, { tools: required, pi: true, fresh: fresh3 });
  const spin = prompter?.spinner();
  spin?.start("Looking around\u2026");
  const known = Boolean(options.user || savedString2(saved2, "githubUser"));
  const knownRoot = Boolean(options.reposRoot || savedString2(saved2, "reposRoot"));
  const detection = await detect(ctx, {
    needLogin: !known,
    wantGithubDetails: Boolean(prompter),
    needScan: Boolean(prompter) || !knownRoot,
    probePi: !readOnly,
    probeDotnetVersion: !readOnly,
    login: options.user || savedString2(saved2, "githubUser") || void 0
  });
  spin?.stop("Looked around");
  const toolErrors = requiredToolErrors(ctx, detection, options, Boolean(prompter));
  if (toolErrors.length && !readOnly) throw new SetupError(toolErrors.join("\n"));
  const guided = prompter ? await guidedResolution({ ctx, options, detection, saved: saved2, manifest, p: prompter, toolErrors }) : void 0;
  if (guided === CANCEL) return cancelled(ctx);
  const r2 = guided?.r ?? resolveAll(ctx, options, detection, saved2, {}, manifest);
  const editPath = !options.noEditShellProfile && (guided ? guided.editPath : options.editShellProfile || fresh3);
  const better = detection.candidates[0]?.path;
  if (!prompter && r2.settings.rootSource === "default" && better && better !== r2.settings.reposRoot) {
    ctx.out(`pi-setup: repos root defaulted to ~/repos; detected ${better}; pass --repos-root ${better} to use it`);
  }
  if (!prompter) addToolWarnings(r2, detection, toolErrors, ctx);
  const summary2 = summarize(r2, detection, options, Boolean(prompter));
  const chosen = Object.keys(r2.components).filter((id) => r2.components[id].on);
  await ensurePrereqs(ctx, options, prompter, { tools: chosen.flatMap((id) => EXTRA_TOOLS[id] ?? []), pi: false, fresh: fresh3 });
  for (const note2 of linkNotes(ctx, chosen)) ctx.err(`note: ${note2}`);
  if (options.plan) {
    configureShellPath(ctx, editPath, true);
    return finish({ ctx, baseCtx, options, r: r2, detection, lines: summary2, code: 0 });
  }
  const off = offComponents(ctx, r2, manifest);
  const plainReal = !prompter && !options.json && !options.dryRun;
  const applyOptions = {
    dryRun: options.dryRun,
    skipNpm: options.skipNpm || options.dryRun,
    reinstallNpm: options.reinstallNpm,
    inheritNpm: !prompter && !options.json && !plainReal,
    profile: r2.choice.name,
    activeBefore: r2.activeBefore,
    components: r2.records,
    quiet: Boolean(prompter) || plainReal
  };
  const pathMissing = missingBinDirs(ctx).length > 0;
  const run2 = { ctx, options, r: r2, applyOptions, manifest, off, editPath };
  const result3 = prompter ? await applyGuided(run2, prompter) : await applyPlain(run2);
  const noLogins = plainReal && r2.ready.size === 0;
  const shown = prompter || options.json ? [] : summary2.filter((l2) => l2.startsWith("Profile:") || l2.startsWith("lanes:") || l2.startsWith("Kimi") && !noLogins || l2.startsWith("warning:") && !(noLogins && l2.includes("no models yet")) || l2 === KEPT_EDITS || l2.startsWith("AGENTS.md has no") || r2.componentNotes.includes(l2)).map((l2) => l2.startsWith("Profile:") && noLogins && !r2.choice.source.startsWith("flag") ? `Profile: ${r2.choice.name} (final choice after you log in)` : l2);
  let done;
  if (result3.code === 0 && plainReal && !options.plan) {
    const end = plainFinish({ ctx, options, detection, r: r2, wrote: result3.wrote, editPath, pathMissing, piDir });
    shown.push(...end.lines);
    done = end.done;
  }
  const offer = lanesOffered(r2, options, result3.code === 0);
  let pending2 = 0;
  if (prompter && result3.code === 0 && !options.dryRun) {
    pending2 = guidedNotes(prompter, { ctx, options, detection, profile: r2.profile, ready: r2.ready, pathMissing, editPath, offerLanes: offer });
  }
  return finish({ ctx, baseCtx, options, r: r2, detection, lines: shown, code: result3.code, prompter, wrote: result3.wrote, pending: pending2, done });
}
function plainFinish(e) {
  const { ctx, detection, r: r2 } = e;
  const home = setupCmd(ctx);
  const kept = r2.actions.filter((a2) => a2.op === "keep").length;
  const health = finishHealth(installChecks(ctx, detection), { home: ctx.home, skipNpm: e.options.skipNpm, pathEdited: false, githubLogin: Boolean(detection.github.host), pathTodo: e.pathMissing });
  const logins2 = [.../* @__PURE__ */ new Set([...missingLogins(r2.profile, r2.ready), ...health.logins])];
  const steps = [];
  if (e.pathMissing) {
    steps.push(e.editPath || pathInProfile(ctx) ? "Open a new terminal (or run: exec $SHELL -l) so pi is on your PATH." : `Put the tools on your PATH: ${pathFixCommand(ctx)}, then open a new terminal.`);
  }
  if (ctx.env.PI_SETUP_BREW_SHELLENV) steps.push(`Add to your shell profile: eval "$(${ctx.env.PI_SETUP_BREW_SHELLENV} shellenv)"`);
  if (!detection.github.host) steps.push("Log in to GitHub: gh auth login");
  if (health.npmSkipped) steps.push(`Install the pi packages you skipped: ${home}`);
  if (health.pending) steps.push(`Review the files you changed: each has a new version next to it ending in .pi-setup-new`);
  if (logins2.length) {
    steps.push(`Log in to your AI providers: start pi, then type /login for ${logins2.join(", ")}`);
    steps.push(`After logging in, run: ${home} --profile auto`);
  }
  steps.push("Start with: pi");
  steps.push(...lanesNextLines(r2.components.lanes.on));
  const backups = readdirSyncSafe(backupsDir(e.piDir));
  const lines2 = [
    e.wrote ? backups.length ? `Replaced files are backed up in ~/.pi/agent/.pi-setup/backups/. Undo any time: ${home} uninstall` : `Nothing needed backing up. Undo any time: ${home} uninstall` : "",
    health.line,
    ...health.problems.map((p) => `  \u2716 ${p}`),
    ...health.optional.length ? [`Optional, not installed: ${health.optional.join(", ")} (${home} doctor for how)`] : [],
    ...e.wrote || health.todos ? ["", "Next steps:", ...steps.map((s, i2) => `  ${i2 + 1}. ${s}`)] : [],
    "",
    `Full log: ${logPath(ctx).replace(ctx.home, "~")}`
  ].filter((l2, i2, all) => l2 !== "" || i2 > 0 && all[i2 - 1] !== "");
  const done = health.problems.length ? `Setup is in place, but ${health.problems.length} problem(s) need attention (see above).` : e.wrote ? steps.length > 1 ? `Setup finished. Next: follow steps 1\u2013${steps.length} above.` : "Setup finished. Start with: pi" : `Everything up to date.${kept ? ` ${kept} file(s) you changed were kept.` : ""}`;
  return { lines: lines2, done };
}
function cancelled(ctx) {
  ctx.err("Cancelled; nothing written.");
  return 1;
}
function finish({ ctx, baseCtx, options, r: r2, detection, lines: lines2, code, prompter, wrote = true, pending: pending2 = 0, done: closing }) {
  if (options.json) {
    baseCtx.out(jsonReport(r2, detection, code));
    return code;
  }
  for (const line of lines2) (line.startsWith("warning:") ? ctx.err : ctx.out)(line);
  if (code === 0) {
    const readOnly = options.plan || options.dryRun;
    const kept = r2.actions.filter((a2) => a2.op === "keep").length;
    const upToDate = `${prompter ? "Everything is up to date." : "Everything up to date."}${kept ? ` ${kept} file(s) you changed were kept.` : ""}`;
    const done = closing ?? (options.dryRun ? `Dry run: nothing changed. Next: ${setupCmd(ctx)}` : readOnly ? "Nothing was written." : wrote ? "Done. Restart pi (or /reload)." : upToDate);
    const hint = !closing && r2.choice.provisional && !readOnly && wrote ? ` ${r2.choice.reason}.` : "";
    if (prompter && pending2 && !readOnly) prompter.outro(`Installed, with ${pending2} ${pending2 === 1 ? "thing" : "things"} to finish: see "Still to finish" above.`);
    else if (prompter) prompter.outro(`${done}${hint}`);
    else ctx.out(`${done}${hint}`);
  }
  return code;
}
var savedString2, flagMap, pathInProfile, readdirSyncSafe;
var init_run2 = __esm({
  "src/run.ts"() {
    init_lanes_flow();
    init_finish();
    init_config();
    init_apply();
    init_args();
    init_detect();
    init_plan();
    init_backups();
    init_manifest();
    init_reconcile();
    init_prereqs();
    init_prereqs_run();
    init_profiles();
    init_uninstall();
    init_components();
    init_retire();
    init_services();
    init_doctor();
    init_doctor_compact();
    init_install_log();
    init_doctor_probes();
    init_update();
    init_setup_issue();
    init_profiles();
    init_report();
    init_settings();
    init_types();
    init_wizard();
    init_rails();
    init_shell_path();
    savedString2 = (saved2, key) => typeof saved2[key] === "string" ? saved2[key] : "";
    flagMap = (options) => ({
      ...Object.fromEntries(options.with.map((id) => [id, true])),
      ...Object.fromEntries(options.without.map((id) => [id, false]))
    });
    pathInProfile = (ctx) => {
      try {
        return readFileSync40(shellPath(ctx).file, "utf8").split("\n").includes(shellPath(ctx).snippet);
      } catch {
        return false;
      }
    };
    readdirSyncSafe = (dir) => {
      try {
        return readdirSync26(dir);
      } catch {
        return [];
      }
    };
  }
});

// src/cli.ts
import { dirname as dirname18, join as join72 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
var MIN = [22, 19, 0];
function nodeTooOld(version3) {
  const have = version3.replace(/^v/, "").split(".").map(Number);
  for (let i2 = 0; i2 < MIN.length; i2++) {
    if ((have[i2] ?? 0) !== MIN[i2]) return (have[i2] ?? 0) < MIN[i2];
  }
  return false;
}
if (nodeTooOld(process.version)) {
  process.stderr.write(`pi-setup needs Node.js >= 22.19 (found ${process.version}); install it from https://nodejs.org, with brew install node, or with nvm.
`);
  process.exit(1);
}
var repoDir = join72(dirname18(fileURLToPath2(import.meta.url)), "..", "..");
var { realContext: realContext2 } = await Promise.resolve().then(() => (init_context(), context_exports));
var { main: main3 } = await Promise.resolve().then(() => (init_run2(), run_exports));
process.exitCode = await main3(process.argv.slice(2), realContext2(repoDir));
export {
  nodeTooOld
};
