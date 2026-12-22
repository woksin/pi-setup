/**
 * Keeps the brief or plan a subagent was started with. Briefs are living files, so the version a subagent
 * received cannot be recovered later. Each referenced brief is hashed and copied once, by content, into a
 * private directory outside every repository; the caller records path and hash in the subagent's own session.
 *
 * Opt-in: nothing is read or stored until `~/.pi/agent/brief-captures/` exists (PI_BRIEF_CAPTURE_DIR overrides).
 */
import { createHash, randomUUID } from "node:crypto";
import { chmodSync, closeSync, constants, existsSync, fstatSync, futimesSync, linkSync, lstatSync, openSync, readSync, readdirSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { pathSensitive } from "./secret-mask.ts";

export const MAX_BYTES = 256 * 1024;
/** Read and scanned per subagent start, over all briefs: bounds the time a start can be delayed. */
export const MAX_TOTAL_BYTES = 512 * 1024;
export const MAX_FIRST_LEVEL = 12;
export const MAX_SECOND_LEVEL = 6;
export const RETENTION_MS = 60 * 24 * 60 * 60 * 1000;

export type CaptureStatus = "captured" | "withheld" | "missing" | "too-large" | "unresolved" | "error";
export interface Capture {
	/** The reference as written in the prompt or brief. */
	reference: string;
	depth: 1 | 2;
	status: CaptureStatus;
	path?: string;
	sha256?: string;
	bytes?: number;
}
export interface BriefRecord { version: 1; captures: Capture[]; omitted: number }

const URL_TEXT = /\b(?:https?|file|ftp):\/\/[^\s`<>\]"')]+/gi;
// Paths are at most 1024 characters: the bound keeps matching linear on hostile or generated text.
const QUOTED = /`([^`\n]{1,1024})`|"([^"\n]{1,1024})"|'([^'\n]{1,1024})'|\]\(([^)\n]{1,1024})\)/g;
const PATH_RUN = /[\w.@~%+={}/?*[\]-]+/g;
const FILE = /(?<![\w./-])(?:~\/|\/|\.\.?\/)?[\w.@~%+={}/?*[\]-]+\.[a-zA-Z0-9]{1,12}(?![\w/-]|\.[\w/])/g;
const READ_ONLY = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const WHOLE_FILE = new RegExp(`^(?:${FILE.source})$`);
const SPACED_FILE = /^[A-Za-z0-9_/~.@+() -]+\.[A-Za-z0-9]{1,12}$/;
const BRIEF_NAME = /^(?:brief.*|plan.*|handoff.*|.*prompt.*)\.md$/i;
const COPY_NAME = /^[0-9a-f]{64}\.md$/;
const TEMPORARY_NAME = /^\.[0-9a-f-]{36}\.tmp$/;
const TASK_MARKER = "\n---\n# Your Task (below)\n";

function isBrief(path: string): boolean {
	const parts = path.split("/");
	return /\.md$/i.test(path) && (parts.slice(0, -1).includes(".ai-work") || BRIEF_NAME.test(parts.at(-1)!));
}

/** Brief and plan paths named in `text`, in order. Same definition as the skill-recall measurement (Cratis/AI#1571). */
export function briefReferences(text: string, depth: 1 | 2 = 1): string[] {
	const found: [number, string][] = [];
	const rest = text.replace(URL_TEXT, m => " ".repeat(m.length)).replace(QUOTED, (match, ...args) => {
		const value = (args.slice(0, 4).find(v => v !== undefined) as string).trim().replace(/^<+|>+$/g, "");
		const spaced = value.includes(" ") && SPACED_FILE.test(value) && (value.includes("/") || isBrief(value));
		if (!WHOLE_FILE.test(value) && !spaced) return match;
		found.push([args[4] as number, value]);
		return " ".repeat(match.length);
	});
	for (const run of rest.matchAll(PATH_RUN)) {
		if (run[0].length > 1024) continue;
		for (const m of run[0].matchAll(FILE)) found.push([run.index + m.index, m[0]]);
	}
	const briefs = found.sort((a, b) => a[0] - b[0]).map(f => f[1])
		.filter(v => isBrief(v) && (depth === 1 || /^(?:brief|plan)/i.test(basename(v))));
	return [...new Set(briefs)];
}

/** The delegated task without an inherited parent conversation, which names files the task does not. */
export function delegatedTask(prompt: string): string {
	if (!prompt.startsWith("# Parent Conversation Context")) return prompt;
	const at = prompt.lastIndexOf(TASK_MARKER);
	return at === -1 ? prompt : prompt.slice(at + TASK_MARKER.length);
}

function absolute(reference: string, cwd: string): string | undefined {
	if (/[*?{}[\]\\%$\0]/.test(reference)) return undefined;
	if (reference.startsWith("~/")) return join(homedir(), reference.slice(2));
	if (reference.startsWith("~")) return undefined;
	return isAbsolute(reference) ? resolve(reference) : resolve(cwd, reference);
}

export function captureDir(): string {
	return process.env.PI_BRIEF_CAPTURE_DIR || join(homedir(), ".pi", "agent", "brief-captures");
}

function insideRepository(dir: string): boolean {
	for (let at = realpathSync(dir); ; at = dirname(at)) {
		if (existsSync(join(at, ".git"))) return true;
		if (at === dirname(at)) return false;
	}
}

/** True when the owner opted in by creating the directory. Narrows it to the owner; a symlink or a directory in a repository is refused. */
export function captureEnabled(dir = captureDir()): boolean {
	try {
		const st = lstatSync(dir);
		if (!st.isDirectory() || insideRepository(dir)) return false;
		if (st.mode & 0o077) chmodSync(dir, 0o700);
		return true;
	} catch { return false; }
}

/** Accept an existing copy only when it is a private, read-only file with exactly this content. */
function reuse(target: string, content: Buffer): void {
	const fd = openSync(target, READ_ONLY);
	try {
		const st = fstatSync(fd);
		const intact = st.isFile() && (st.mode & 0o777) === 0o400 && st.size === content.length && readUpTo(fd, content.length + 1).equals(content);
		if (!intact) throw new Error("existing copy is not the private read-only copy its name promises");
		const now = new Date();
		futimesSync(fd, now, now);
	} finally { closeSync(fd); }
}

/** Publish the copy under its hash without ever replacing an existing one; a reused copy gets a new retention period. */
function store(dir: string, sha256: string, content: Buffer): void {
	const target = join(dir, `${sha256}.md`), temporary = join(dir, `.${randomUUID()}.tmp`);
	writeFileSync(temporary, content, { flag: "wx", mode: 0o400 });
	try { linkSync(temporary, target); }
	catch (e) {
		if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
		reuse(target, content);
	} finally { unlinkSync(temporary); }
}

/** At most `limit` bytes, whatever the file grows to while it is read. */
function readUpTo(fd: number, limit: number): Buffer {
	const buffer = Buffer.alloc(limit);
	let length = 0;
	for (let n; length < limit && (n = readSync(fd, buffer, length, limit - length, null)) > 0;) length += n;
	return buffer.subarray(0, length);
}

/** The shared scanner, also applied without Markdown emphasis, which hides `**Password:** value` and `__Password:__ value` from it. */
function hasCredential(text: string): boolean {
	const plain = text.replace(/[*`]/g, "");
	// Underscores inside a word, as in `api_key`, belong to the name.
	return [text, plain, plain.replace(/(?<![A-Za-z0-9_])_+|_+(?![A-Za-z0-9_])/g, "")].some(pathSensitive);
}

function captureOne(reference: string, depth: 1 | 2, cwd: string, dir: string, limit: number): { capture: Capture; text?: string; read?: number } {
	const capture: Capture = { reference, depth, status: "unresolved" };
	const path = absolute(reference, cwd);
	if (!path) return { capture };
	capture.path = path;
	let fd: number | undefined;
	try {
		const real = realpathSync(path);
		// A link named like a brief must not make this read something else.
		if (!isBrief(real)) return { capture };
		fd = openSync(real, READ_ONLY);
		const st = fstatSync(fd);
		if (!st.isFile()) return { capture };
		if (st.size > limit) return { capture: { ...capture, status: "too-large", bytes: st.size } };
		const content = readUpTo(fd, limit + 1);
		if (content.length > limit) return { capture: { ...capture, status: "too-large", bytes: st.size } };
		capture.bytes = content.length;
		const text = content.toString("utf8");
		// Neither copy nor hash: the hash of a short secret can be guessed.
		if (hasCredential(text)) return { capture: { ...capture, status: "withheld" }, read: content.length };
		const sha256 = createHash("sha256").update(content).digest("hex");
		store(dir, sha256, content);
		return { capture: { ...capture, status: "captured", sha256 }, text, read: content.length };
	} catch (e) {
		const missing = ["ENOENT", "ENOTDIR"].includes((e as NodeJS.ErrnoException).code ?? "");
		return { capture: { ...capture, status: missing ? "missing" : "error" } };
	} finally { if (fd !== undefined) closeSync(fd); }
}

/** Capture the briefs a prompt names and the briefs those name. Undefined when the prompt names none. */
export function captureBriefs(prompt: string, cwd: string, dir = captureDir()): BriefRecord | undefined {
	const first = briefReferences(delegatedTask(prompt));
	if (!first.length) return undefined;
	const captures: Capture[] = [], seen = new Set<string>(), second: string[] = [];
	let left = MAX_TOTAL_BYTES;
	const add = (reference: string, depth: 1 | 2) => {
		const key = absolute(reference, cwd) ?? reference;
		if (seen.has(key)) return;
		seen.add(key);
		const { capture, text, read = 0 } = captureOne(reference, depth, cwd, dir, Math.min(MAX_BYTES, left));
		left -= read;
		captures.push(capture);
		if (text !== undefined && depth === 1) second.push(...briefReferences(text, 2));
	};
	for (const reference of first.slice(0, MAX_FIRST_LEVEL)) add(reference, 1);
	const nested = [...new Set(second)].filter(r => !seen.has(absolute(r, cwd) ?? r));
	for (const reference of nested.slice(0, MAX_SECOND_LEVEL)) add(reference, 2);
	const omitted = Math.max(0, first.length - MAX_FIRST_LEVEL) + Math.max(0, nested.length - MAX_SECOND_LEVEL);
	return { version: 1, captures, omitted };
}

/** Remove copies unused for the retention period. Only touches files this module names. */
export function pruneCaptures(dir = captureDir(), now = Date.now()): number {
	let removed = 0;
	for (const name of readdirSync(dir)) {
		if (!COPY_NAME.test(name) && !TEMPORARY_NAME.test(name)) continue;
		const file = join(dir, name);
		try {
			const st = lstatSync(file);
			if (st.isFile() && now - st.mtimeMs > RETENTION_MS) { unlinkSync(file); removed++; }
		} catch { /* another session pruned it */ }
	}
	return removed;
}
