/** Cooperative executable-position checks only. Never reads payloads or expands opaque execution. */
import { shellInvocations } from "./shell-invocations.ts";
import { basename } from "node:path";
import { simpleCommands } from "../extensions/wait-guard.ts";
import { shellCommands } from "../extensions/cratis-cli-guard.ts";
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
const graphqlEndpoint = /^(?:\/?graphql|https:\/\/[^/]+\/graphql)$/;
interface ApiRequest { endpoint: string; method?: string; fields: string[]; input: boolean; unknown: boolean }
const API_VALUE = new Set(["--hostname", "--header", "-H", "--jq", "-q", "--template", "-t", "--cache", "--preview", "-p"]);
const API_BOOLEAN = new Set(["--paginate", "--slurp", "--silent", "--include", "-i", "--verbose"]);
function apiRequest(args: Words): ApiRequest {
	const request: ApiRequest = { endpoint: "", fields: [], input: false, unknown: false };
	for (let i = 1; i < args.length; i++) {
		const word = args[i];
		const option = /^(--[^=]+|-)(?:=(.*))?$/.exec(word);
		const short = /^(-[XFfHqtp])(.*)$/.exec(word);
		const flag = short?.[1] ?? option?.[1] ?? word;
		const attached = short ? short[2].replace(/^=/, "") || undefined : option?.[2];
		const value = () => attached ?? args[++i] ?? "";
		if (flag === "-X" || flag === "--method") {
			if (request.method !== undefined) request.unknown = true;
			request.method = value().toUpperCase();
		} else if (["-f", "-F", "--field", "--raw-field"].includes(flag)) request.fields.push(value());
		else if (flag === "--input") { request.input = true; value(); }
		else if (API_VALUE.has(flag)) value();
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
function fieldKey(field: string): string { return field.split("=", 1)[0]; }
function graphqlRead(fields: string[]): boolean {
	const queries = fields.filter(field => fieldKey(field) === "query");
	return queries.length === 1 && /^query=\s*(?:query\b|\{)/.test(queries[0]) && !/\bmutation\b/.test(queries[0])
		&& fields.every(field => /^(?:query|operationName|variables\[[A-Za-z_]\w*\]|[A-Za-z_]\w*)=/.test(field)
			&& !/^(?:body|title|comment|subject)$/.test(fieldKey(field)));
}
function textFreeApi(request: ApiRequest): boolean {
	const { endpoint, method, fields } = request;
	const path = endpoint.replace(/^https:\/\/[^/]+\//, "").replace(/^\//, "");
	const exactFields = (pattern: RegExp) => fields.every(field => pattern.test(field));
	if (method === "PUT" && /^repos\/[^/]+\/[^/]+\/pulls\/\d+\/merge$/.test(path)) {
		return exactFields(/^(?:merge_method=(?:merge|squash|rebase)|sha=[0-9a-f]{40})$/i);
	}
	const resource = /^repos\/[^/]+\/[^/]+\/issues\/\d+\/(labels|assignees)(?:\/([^/?#]+))?$/.exec(path);
	if (resource) {
		if (resource[2]) return method === "DELETE" && !fields.length;
		return ["POST", "PUT", "DELETE"].includes(method ?? (fields.length ? "POST" : "GET")) &&
			exactFields(resource[1] === "labels" ? /^labels\[\](?:=(?!@).*)?$/ : /^assignees\[\](?:=(?!@).*)?$/);
	}
	return false;
}
function apiWrite(args: Words, isLiteral: () => boolean): boolean {
	const request = apiRequest(args);
	if (request.input || request.unknown) return true;
	if (graphqlEndpoint.test(request.endpoint)) {
		return ![undefined, "GET", "POST"].includes(request.method) || !graphqlRead(request.fields) || !isLiteral();
	}
	if ((request.method === undefined || request.method === "GET") && !request.fields.length) return false;
	return !textFreeApi(request);
}
function ghWrite(words: Words, isLiteral: () => boolean): boolean {
	const { args, unknown } = ghCommand(words);
	if (unknown) return true;
	const [family, verb] = args;
	if (family === "api") return apiWrite(args, isLiteral);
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
function executablePublication(command: Executable, isLiteral: () => boolean): PublicationCode | undefined {
	if (command.unsupported) return "unsupported-env";
	const { words } = command, name = basename(words[0] ?? "");
	if (name === "gh" && ghWrite(words, isLiteral)) return "gh-publication";
	if (["curl", "wget"].includes(name) && httpWrite(words)) return "http-publication";
}
/** Literal top-level commands only: no interpreter/eval/script/xargs/substitution inspection. */
export function publicationGuard(command: string): PublicationCode | undefined {
	let literalCommands: Map<string, boolean> | undefined;
	for (const tokens of simpleCommands(command.replace(/\\\r?\n/g, ""), false, true)) {
		const code = executablePublication(executable(tokens), () => {
			// Only GraphQL's exemption needs quote provenance: single-quoted variables are
			// GraphQL syntax, but shell interpolations can change the operation entirely.
			if (!literalCommands) {
				literalCommands = new Map();
				for (const call of shellCommands(command)) {
					const key = JSON.stringify(call.words);
					literalCommands.set(key, !call.dynamic.size && literalCommands.get(key) !== false);
				}
			}
			return literalCommands.get(JSON.stringify(tokens)) === true;
		});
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
