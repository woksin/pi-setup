/** Cooperative executable-position checks only. Never reads payloads or expands opaque execution. */
import { shellInvocations } from "./shell-invocations.ts";
import { basename } from "node:path";
import { simpleCommands } from "../extensions/wait-guard.ts";
import { APPEND_ONLY_REASON } from "./publish-request.ts";

export type PublicationCode = "gh-publication" | "http-publication" | "unsupported-env" | "malformed-execution";
export const PUBLICATION_REASON = `publish guard: use the publish tool for GitHub text (GitHub Enterprise: set its host field, e.g. host: "ghe.example.com", after \`gh auth login --hostname\`). It scans the exact captured payload before sending. ${APPEND_ONLY_REASON} Rewrite refused text; do not evade checks. Only the user may disable this guard with /guards off publish.`;
type Word = string;
type Words = Word[];
interface Executable { words: Words; unsupported?: boolean }
const assignment = (word: Word) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(word);
const help = (word: Word) => ["--help", "--version"].includes(word);
function envOperand(word: Word): boolean { return ["-u", "--unset", "-C", "--chdir"].includes(word); }
function envSkip(word: Word): boolean {
	return assignment(word) || ["-i", "--ignore-environment"].includes(word) || /^(?:--(?:unset|chdir)=|-[uC].+)/.test(word);
}
function envStep(word: Word, remaining: number): number {
	if (envSkip(word)) return 1;
	if (envOperand(word)) return remaining > 1 ? 2 : -1;
	// Unknown flags (notably -S/--split-string) are deliberately not interpreted.
	return word.startsWith("-") ? -1 : 0;
}
function envCommand(words: Words): Executable {
	let index = 1;
	while (index < words.length) {
		const word = words[index];
		if (help(word)) return { words: [] };
		if (word === "--") return { words: words.slice(index + 1) };
		const step = envStep(word, words.length - index);
		if (step < 0) return { words: [], unsupported: true };
		if (step === 0) return { words: words.slice(index) };
		index += step;
	}
	return { words: [] };
}
function wrapperHelp(word: Word): boolean { return help(word) || ["-v", "-V"].includes(word); }
function wrapperIndex(words: Words, name: string): number {
	let index = 1;
	while (["--", "-p", "-c", "-l"].includes(words[index])) index++;
	if (name === "exec" && words[index] === "-a") index += 2;
	return index;
}
function wrapper(words: Words): Executable | undefined {
	const name = basename(words[0] ?? "");
	if (name === "env") return envCommand(words);
	if (name === "rtk" && words[1] === "proxy") return { words: words.slice(2) };
	if (!["command", "exec", "nohup"].includes(name)) return;
	if (wrapperHelp(words[1])) return { words: [] };
	return { words: words.slice(wrapperIndex(words, name)) };
}
/** Shell reserved words that can precede a command in executable position; the command after them still runs. */
const CONTROL_WORDS = new Set(["if", "then", "elif", "else", "while", "until", "do", "!", "{"]);
const prefixWord = (word: Word) => assignment(word) || CONTROL_WORDS.has(word);
function skipPrefixes(words: Words): string[] {
	let rest = words;
	while (rest.length) {
		if (rest[0] === "time") rest = rest.slice(rest[1] === "-p" ? 2 : 1);
		else if (prefixWord(rest[0])) rest = rest.slice(1);
		else break;
	}
	return rest;
}
export function executable(tokens: Words): Executable {
	let words = tokens;
	for (let depth = 0; depth < 8; depth++) {
		words = skipPrefixes(words);
		const next = wrapper(words);
		if (!next) return { words };
		if (next.unsupported) return next;
		words = next.words;
	}
	return { words: [], unsupported: true };
}
function ghCommand(words: Words): { args: Words; unknown?: boolean } {
	let index = 1;
	while (words[index]?.startsWith("-")) {
		const word = words[index++];
		if (["--help", "--version", "-h"].includes(word)) return { args: [] };
		if (["--repo", "-R", "--hostname", "--config"].includes(word)) { index++; continue; }
		if (/^(?:--(?:repo|hostname|config)=|-R.+)/.test(word)) continue;
		return { args: [], unknown: true };
	}
	return { args: words.slice(index) };
}
const textFlag = (word: Word) => /^--(?:title|body|body-file|comment|subject)(?:=|$)/.test(word);
const textShortFlag = (word: Word) => /^-[^-]*[tbFc]/.test(word);
const TEXT_SHORT_VERBS = new Set(["edit", "review", "close", "reopen", "merge", "revert"]);
const notesFlag = (word: Word) => /^--(?:notes(?:-.*)?|generate-notes)(?:=|$)/.test(word);
// Inspect these flags before any gh parser can consume a following word as an option value.
const PUBLICATION_OPTION = /(?:^|[\s'"`\\;|&()<>])(?:-[fFbtm]|--(?:field|raw-field|input|body|body-file|comment|title|message|notes)(?=$|[\s='"`\\;|&()<>]))/;
const graphqlEndpoint = /^(?:\/?graphql|https:\/\/[^/]+\/graphql)$/;
interface ApiRequest { endpoint: string; method?: string; unknown: boolean }
const API_VALUE = new Set(["--hostname", "--header", "-H", "--jq", "-q", "--template", "--cache", "--preview", "-p"]);
const API_BOOLEAN = new Set(["--paginate", "--slurp", "--silent", "--include", "-i", "--verbose"]);
function apiRequest(args: Words): ApiRequest {
	const request: ApiRequest = { endpoint: "", unknown: false };
	for (let i = 1; i < args.length; i++) {
		const word = args[i];
		const option = /^(--[^=]+)(?:=(.*))?$/s.exec(word);
		const short = /^(-[XHqp])(.+)?$/s.exec(word);
		const flag = short?.[1] ?? option?.[1] ?? word;
		const attached = short?.[2]?.replace(/^=/, "") ?? option?.[2];
		const value = () => attached ?? args[++i] ?? "";
		if (flag === "-X" || flag === "--method") {
			if (request.method !== undefined) request.unknown = true;
			request.method = value().toUpperCase();
		} else if (API_VALUE.has(flag)) value();
		else if (API_BOOLEAN.has(flag)) continue;
		else if (word === "--") {
			if (!request.endpoint && i + 2 === args.length) request.endpoint = args[i + 1];
			else request.unknown = true;
			break;
		} else if (!word.startsWith("-") && !request.endpoint) request.endpoint = word;
		else request.unknown = true;
	}
	return request;
}
function textFreeApi({ endpoint, method }: ApiRequest): boolean {
	const path = endpoint.replace(/^https:\/\/[^/]+\//, "").replace(/^\//, "");
	if (method === "PUT" && /^repos\/[^/]+\/[^/]+\/pulls\/\d+\/merge$/.test(path)) return true;
	if (/^repos\/[^/]+\/[^/]+\/issues\/\d+\/(?:labels|assignees)$/.test(path)) {
		return method === "POST" || method === "PUT" || method === "DELETE";
	}
	return method === "DELETE" && /^repos\/[^/]+\/[^/]+\/issues\/\d+\/(?:labels|assignees)\/[^/?#]+$/.test(path);
}
function apiWrite(args: Words): boolean {
	const request = apiRequest(args);
	if (request.unknown || graphqlEndpoint.test(request.endpoint)) return true;
	if (request.method === undefined || request.method === "GET") return false;
	return !textFreeApi(request);
}
function ghWrite(words: Words): boolean {
	const { args, unknown } = ghCommand(words);
	if (unknown) return true;
	const [family, verb] = args;
	if (family === "api") return apiWrite(args);
	if (family === "release") return ["create", "edit"].includes(verb) || args.slice(2).some(notesFlag);
	if (family === "gist") return ["create", "edit"].includes(verb);
	if (family === "alias") return ["set", "import"].includes(verb);
	if (!["issue", "pr"].includes(family)) return false;
	if (["view", "list", "status", "checks", "diff"].includes(verb)) return false;
	if (["create", "new", "comment"].includes(verb)) return true;
	return args.slice(2).some(arg => textFlag(arg) || (TEXT_SHORT_VERBS.has(verb) && textShortFlag(arg)));
}
function githubUrl(value: Word): boolean {
	try { return ["api.github.com", "uploads.github.com"].includes(new URL(value).hostname); }
	catch { return false; }
}
const HTTP_VALUES = new Set(["--header", "--output", "--user", "--config", "--proxy", "--user-agent", "--referer", "--connect-timeout", "--max-time"]);
/** Short options that consume a value (rest of the cluster or the next word), per tool. */
const SHORT_VALUES: Record<string, string> = { curl: "AbcCdDeEFHKmoPQrTuUwxXyYzt", wget: "OoaeiBPTtwQUlIXDRAY" };
function httpPayload(word: Word): boolean {
	return /^--(?:data(?:-[a-z]+)?|json|form|upload-file|post-data|post-file|body-data|body-file)(?:=|$)/.test(word);
}
interface HttpState { tool: string; target: boolean; write: boolean }
const readMethod = (value: Word) => ["GET", "HEAD"].includes(value.toUpperCase());
function clusterEffect(state: HttpState, flag: Word, value: Word): void {
	if (state.tool !== "curl") return;
	if (flag === "X") state.write ||= !readMethod(value);
	else if ("dFT".includes(flag)) state.write = true;
}
/** Parses a `-sXPOST`-style cluster left to right; the first value option ends it. Returns words consumed. */
function httpCluster(state: HttpState, word: Word, next: Word): number {
	const valued = SHORT_VALUES[state.tool] ?? "";
	const found = [...word.slice(1)].findIndex(flag => valued.includes(flag));
	if (found < 0) return 1;
	const attached = word.slice(found + 2);
	clusterEffect(state, word[found + 1], attached || next);
	return attached ? 1 : 2;
}
function httpMethod(state: HttpState, word: Word, next: Word): number {
	if (["--request", "--method"].includes(word)) { state.write ||= !readMethod(next); return 2; }
	if (!/^--(?:request|method)=/.test(word)) return 0;
	state.write ||= !readMethod(word.replace(/^--(?:request|method)=/, ""));
	return 1;
}
function httpLong(state: HttpState, word: Word, next: Word): number {
	const method = httpMethod(state, word, next);
	if (method) return method;
	if (httpPayload(word)) { state.write = true; return word.includes("=") ? 1 : 2; }
	if (HTTP_VALUES.has(word)) return 2;
	if (word === "--url") { state.target ||= githubUrl(next); return 2; }
	state.target ||= githubUrl(word.replace(/^--url=/, ""));
	return 1;
}
function httpArgument(cursor: { words: Words; index: number; state: HttpState }): number {
	const { words, index, state } = cursor, word = words[index], next = words[index + 1] ?? "";
	return /^-[^-]/.test(word) ? httpCluster(state, word, next) : httpLong(state, word, next);
}
function httpWrite(words: Words): boolean {
	const state: HttpState = { tool: basename(words[0] ?? ""), target: false, write: false };
	for (let index = 1; index < words.length;) index += httpArgument({ words, index, state });
	return state.target && state.write;
}
function executablePublication(command: Executable, hasPublicationOption: boolean): PublicationCode | undefined {
	if (command.unsupported) return "unsupported-env";
	const { words } = command, name = basename(words[0] ?? "");
	if (name === "gh" && (hasPublicationOption || words.some(word => PUBLICATION_OPTION.test(word)) || ghWrite(words))) return "gh-publication";
	if (["curl", "wget"].includes(name) && httpWrite(words)) return "http-publication";
}
/** Literal top-level commands only; does not interpret scripts or eval. */
export function publicationGuard(command: string): PublicationCode | undefined {
	const joined = command.replace(/\\\r?\n/g, "");
	const hasPublicationOption = PUBLICATION_OPTION.test(joined);
	for (const tokens of simpleCommands(joined, false, true)) {
		const code = executablePublication(executable(tokens), hasPublicationOption);
		if (code) return code;
	}
}
/** Matches the host's explicit job and nested-tool shapes, without searching arbitrary string fields. */
export function publicationInput(name: string, value: unknown, depth = 0): PublicationCode | undefined {
	const normalized = shellInvocations(name, value, process.cwd(), depth);
	if (normalized.error) return "malformed-execution";
	for (const call of normalized.calls) {
		if (call.command === undefined) continue;
		const code = publicationGuard(call.command);
		if (code) return code;
	}
}
