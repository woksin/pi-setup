import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import extension from "../extensions/brief-capture.ts";
import { briefReferences, captureBriefs, captureEnabled, delegatedTask, MAX_BYTES, MAX_FIRST_LEVEL, MAX_TOTAL_BYTES, pruneCaptures, RETENTION_MS } from "./brief-capture.ts";
import { processRoles } from "./output-cap.ts";
import { tempDir } from "./test-tmp.ts";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
function setup() {
	const cwd = tempDir("brief-cwd-"), dir = tempDir("brief-store-");
	return { cwd, dir, write: (name: string, text: string) => { writeFileSync(join(cwd, name), text); return join(cwd, name); } };
}

test("finds briefs and plans, not other files or URLs", () => {
	assert.deepEqual(briefReferences("Read `.ai-work/x/task.md`, /a/plan-2.md. and README.md; see https://h.io/plan.md and src/plan.ts"),
		[".ai-work/x/task.md", "/a/plan-2.md"]);
	assert.deepEqual(briefReferences('Follow "/a b/brief one.md" then [it](docs/PLAN.md), again docs/PLAN.md'), ["/a b/brief one.md", "docs/PLAN.md"]);
	assert.deepEqual(briefReferences(".ai-work/notes.md .ai-work/plan.md", 2), [".ai-work/plan.md"]);
});

test("stays fast on long runs without a path", () => {
	const start = performance.now();
	for (const unit of ["+", "](", "`", "a.", "/", `${"+".repeat(1023)} `]) assert.deepEqual(briefReferences(unit.repeat(128 * 1024 / unit.length)), []);
	assert.ok(performance.now() - start < 2000);
});

test("ignores briefs named only in an inherited parent conversation", () => {
	const prompt = "# Parent Conversation Context\n\n[User]: old plan.md\n\n---\n# Your Task (below)\nDo brief.md";
	assert.deepEqual(briefReferences(delegatedTask(prompt)), ["brief.md"]);
});

test("a rewritten brief keeps both versions, each private and read-only", () => {
	const { cwd, dir, write } = setup();
	const path = write("plan.md", "one");
	const first = captureBriefs("Do plan.md", cwd, dir)!;
	write("plan.md", "two");
	const second = captureBriefs("Do plan.md", cwd, dir)!;
	assert.deepEqual(first.captures, [{ reference: "plan.md", depth: 1, status: "captured", path, bytes: 3, sha256: sha("one") }]);
	assert.equal(second.captures[0].sha256, sha("two"));
	assert.equal(readFileSync(join(dir, `${sha("one")}.md`), "utf8"), "one");
	assert.equal(statSync(join(dir, `${sha("one")}.md`)).mode & 0o777, 0o400);
	assert.equal(readdirSync(dir).length, 2);
});

test("follows briefs one level and reports missing, oversized and capped references", () => {
	const { cwd, dir, write } = setup();
	write("brief.md", "See plan.md and missing/plan.md");
	write("plan.md", "See plan-deep.md");
	write("plan-deep.md", "deep");
	write("plan-big.md", "x".repeat(MAX_BYTES + 1));
	const record = captureBriefs("brief.md plan-big.md plan-*.md", cwd, dir)!;
	assert.deepEqual(record.captures.map(c => [c.reference, c.depth, c.status]), [
		["brief.md", 1, "captured"], ["plan-big.md", 1, "too-large"], ["plan-*.md", 1, "unresolved"],
		["plan.md", 2, "captured"], ["missing/plan.md", 2, "missing"]]);
	const many = Array.from({ length: MAX_FIRST_LEVEL + 2 }, (_, i) => `plan-${i}.md`).join(" ");
	assert.equal(captureBriefs(many, cwd, dir)!.omitted, 2);
	assert.equal(captureBriefs("no brief here", cwd, dir), undefined);
});

test("stores nothing for a brief with a credential or a link to another kind of file", () => {
	const { cwd, dir, write } = setup();
	write("plan.md", `token ${"sk-ant-"}${"a1B2".repeat(10)}`);
	write("plan-2.md", `- **Password:** ${"a1B2".repeat(5)}`);
	write("plan-3.md", `__Password:__ ${"a1B2".repeat(5)}`);
	symlinkSync(write("other.json", "{}"), join(cwd, "brief.md"));
	const record = captureBriefs("plan.md plan-2.md plan-3.md brief.md", cwd, dir)!;
	assert.deepEqual(record.captures.map(c => [c.status, c.sha256]), [["withheld", undefined], ["withheld", undefined], ["withheld", undefined], ["unresolved", undefined]]);
	assert.deepEqual(readdirSync(dir), []);
});

test("reads a bounded total per start", () => {
	const { cwd, dir, write } = setup();
	const names = Array.from({ length: MAX_TOTAL_BYTES / MAX_BYTES + 1 }, (_, i) => `plan-${i}.md`);
	for (const name of names) write(name, `${name}${" x".repeat(MAX_BYTES / 2)}`.slice(0, MAX_BYTES));
	assert.deepEqual(captureBriefs(names.join(" "), cwd, dir)!.captures.map(c => c.status), [...names.slice(1).map(() => "captured"), "too-large"]);
});

test("does not report a planted file or link as a copy", () => {
	const { cwd, dir, write } = setup();
	symlinkSync(write("plan.md", "one"), join(dir, `${sha("one")}.md`));
	writeFileSync(join(dir, `${sha("two")}.md`), "other");
	write("brief.md", "two");
	writeFileSync(join(dir, `${sha("three")}.md`), "three", { mode: 0o600 });
	write("plan-3.md", "three");
	assert.deepEqual(captureBriefs("plan.md brief.md plan-3.md", cwd, dir)!.captures.map(c => [c.status, c.sha256]), Array(3).fill(["error", undefined]));
});

test("refuses a store inside a repository", () => {
	const { cwd } = setup();
	mkdirSync(join(cwd, "captures"));
	assert.equal(captureEnabled(join(cwd, "captures")), true);
	mkdirSync(join(cwd, ".git"));
	assert.equal(captureEnabled(join(cwd, "captures")), false);
});

test("prunes only expired copies", () => {
	const { cwd, dir, write } = setup();
	write("plan.md", "one"); captureBriefs("plan.md", cwd, dir);
	write("plan.md", "two"); captureBriefs("plan.md", cwd, dir);
	writeFileSync(join(dir, "mine.md"), "");
	const old = new Date(Date.now() - RETENTION_MS - 1000);
	for (const f of [`${sha("one")}.md`, `${sha("two")}.md`, "mine.md"]) utimesSync(join(dir, f), old, old);
	captureBriefs("plan.md", cwd, dir); // still in use: retention restarts
	assert.equal(pruneCaptures(dir), 1);
	assert.deepEqual(readdirSync(dir).sort(), [`${sha("two")}.md`, "mine.md"].sort());
});

test("records only in subagent sessions and only after opting in", () => {
	const { cwd, dir, write } = setup();
	write("plan.md", "one");
	const handlers: Record<string, any> = {}, entries: any[] = [];
	extension({ on: (n: string, h: any) => { handlers[n] = h; }, appendEntry: (type: string, data: any) => entries.push([type, data]) } as any);
	const ctx = (id: string) => ({ cwd, sessionManager: { getSessionId: () => id, getSessionFile: () => "session.jsonl" } });
	const roles = processRoles(), primary = roles.primary, previous = process.env.PI_BRIEF_CAPTURE_DIR;
	const off = join(dir, "off"), on = join(dir, "on");
	try {
		roles.primary = "main";
		process.env.PI_BRIEF_CAPTURE_DIR = off;
		handlers.before_agent_start({ prompt: "plan.md" }, ctx("child"));
		assert.equal(existsSync(off), false);
		mkdirSync(on);
		chmodSync(on, 0o755);
		process.env.PI_BRIEF_CAPTURE_DIR = on;
		handlers.before_agent_start({ prompt: "plan.md" }, ctx("main"));
		handlers.before_agent_start({ prompt: "plan.md" }, { cwd, sessionManager: { getSessionId: () => "child", getSessionFile: () => undefined } });
		assert.deepEqual(readdirSync(on), []);
		assert.deepEqual(entries, []);
		handlers.before_agent_start({ prompt: "plan.md" }, ctx("child"));
		assert.deepEqual(entries.map(([type, data]) => [type, data.captures[0].sha256]), [["brief-capture", sha("one")]]);
		assert.equal(statSync(on).mode & 0o777, 0o700);
		symlinkSync(on, off);
		assert.equal(captureEnabled(off), false);
	} finally {
		roles.primary = primary;
		if (previous === undefined) delete process.env.PI_BRIEF_CAPTURE_DIR; else process.env.PI_BRIEF_CAPTURE_DIR = previous;
	}
});
