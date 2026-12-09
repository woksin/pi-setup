/**
 * cratis-cli-guard — deterministic safety net for `cratis chronicle` commands.
 * Disable confirmations with /guards off cratis (add --persist to keep it across processes).
 * Production-target checks remain active: guard-off permits only non-production mutations.
 *
 * Scope matches the Cratis AI store-mutation hook (Cratis/AI v3.3.0): only the `chronicle`
 * group is guarded. Its read-only commands run freely; every other chronicle command —
 * replay, retry, clearing quarantine, job control, recommendations, adding or removing users,
 * applications and subscriptions, and any chronicle command this list does not know — is
 * state-changing or unknown and:
 *   - with a UI: requires explicit confirmation, showing the command and the active context;
 *   - without a UI (subagents, headless): is blocked, so the agent must report it instead.
 * `cratis prologue start` is guarded the same way: it sets up capture of a running system and enables
 * change data capture / logical replication (publications, replication slots) on the target database,
 * which persists until removed. `prologue interpret` only reads local capture files.
 * Other groups (ai, context, init, screenplay, run, …) only change local state and are not guarded.
 *
 * `cratis` counts only in command position: at the start of a simple command (after ; & | && ||
 * newlines, ( ), $( ) and backticks), after environment assignments and wrappers (sudo, env, time,
 * rtk proxy, …), and inside `bash -c '…'` / `sh -c` / `eval`. Arguments and quoted text — search
 * terms, commit messages, PR titles, paths — are never treated as a call.
 *
 * Layering with the Cratis hooks: where the Cratis Pi hooks are installed under process.cwd() AND their extension is proven loaded (its `cratis_quality_gate` tool is registered from that directory; an untrusted project's hooks never count, and no repository script is run then) (lib/cratis-hooks-detect.ts),
 * this guard runs cratis-guard-store-mutations.sh on a chronicle mutation it would confirm and stands down only when the
 * script itself blocks it for a direct bash event (other execution envelopes are denied locally; a silent no-op such as missing `jq`, a timeout or an error keeps this guard blocking)
 * (one block, one message; CRATIS_HOOKS_ALLOW_STORE_MUTATIONS=1 is the switch, /guards off cratis is not needed) and
 * reads the Cratis read-only list at runtime (falling back to the list below when absent or unparsable). It keeps what
 * Cratis lacks: `prologue start` confirmation, and — when a human has set the Cratis switch — the production check
 * (a production target is still denied; anything else runs without a prompt). Outside such repositories nothing changes.
 *
 * Production (orchestration: state-changing commands only; read-only commands are allowed and logged):
 * besides the prod/production name heuristic, ~/.pi/agent/cratis-production.json (re-read at every check;
 * missing/invalid → built-in defaults, logged) lists production `contexts` (glob `*`, case-insensitive),
 * `clientIds`, `hosts` (substring of a server/connection string) and `portForwardIsProduction` (the localhost
 * port of the effective server is the local port of a running `kubectl port-forward`; a failing `ps` is
 * "unknown" and never denies by itself). A match is denied at once in orchestration; elsewhere the prompt shows it.
 */
import { shellGuard } from "../lib/shell-invocations.ts";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { cratisHookActive, cratisReadOnlyCommands, cratisVerdict, spawnRunner } from "../lib/cratis-hooks-detect.ts";
import type { CratisRunner } from "../lib/cratis-hooks-detect.ts";
import { isGuardOff } from "../lib/guards.ts";
import { guardSelect, isOrchestrated, orchLog } from "../lib/orchestration.ts";

// `cratis chronicle <path>` commands that only read state (cratis llm-context, CLI 3.13–3.15).
const CHRONICLE_READ_ONLY = new Set<string>([
	"diagnose",
	"auth status",
	"applications list",
	"event-stores list",
	"event-types list",
	"event-types show",
	"events get",
	"events tail",
	"failed-partitions list",
	"failed-partitions show",
	"identities list",
	"jobs get",
	"jobs list",
	"namespaces list",
	"observers list",
	"observers show",
	"projections list",
	"projections show",
	"read-models get",
	"read-models instances",
	"read-models list",
	"read-models occurrences",
	"read-models snapshots",
	"recommendations list",
	"subscriptions list",
	"users list",
]);

const normalizePath = (path: string) => path.trim().toLowerCase().split(/\s+/).join(" ");
/** The read-only paths (after `chronicle`): built-in list plus the extraReadOnly list of cratis-production.json. */
export function readOnlyList(extraReadOnly: readonly string[] = []): string[] {
	return [...new Set([...CHRONICLE_READ_ONLY, ...extraReadOnly.map(normalizePath).filter(Boolean)])];
}

const HELP_FLAGS = new Set(["--help", "-h", "--version", "-v"]);
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "mksh", "ash", "fish"]);
// Wrappers that run the next word as the command (their own options are skipped).
const WRAPPERS = new Set(["sudo", "env", "time", "nohup", "command", "exec", "nice", "xargs", "timeout", "stdbuf"]);

export interface CratisInvocation {
	text: string;
	path: string;
	readOnly: boolean;
}

interface HereDocument { delimiter: string; tabs: boolean; quoted: boolean; body: string }
export interface Redirect { operator: string; target: string }
export interface ShellCommand {
	words: string[];
	redirects: Redirect[];
	substitutions: { word: number; commands: ShellCommand[] }[];
	dynamic: Set<number>;
	assignments: Set<number>;
	parameters: { word: number; name: string }[];
	documents: HereDocument[];
	pipe: boolean;
}

const newCommand = (): ShellCommand => ({
	words: [], redirects: [], substitutions: [], dynamic: new Set(), assignments: new Set(), parameters: [], documents: [], pipe: false,
});
const PARAMETER = /\$(?:\{[!#]?([A-Za-z_]\w*)|([A-Za-z_]\w*))/y;
const REDIRECT = /(?:[0-9]+|&)?(?:<<<|<<-?|<>|<&|>>|>\||>&|>|<)/y;

/** The words, literal redirects and substitutions of simple shell commands; heredoc text is not tokenized as code. */
export function shellCommands(input: string): ShellCommand[] {
	return shellList(input, 0, 0).commands;
}

function shellList(input: string, start: number, depth: number, stop?: string): { commands: ShellCommand[]; end: number } {
	const commands: ShellCommand[] = [], pending: HereDocument[] = [];
	let i = start, groups = 0, command = newCommand();
	let word = "", inWord = false, dynamic = false, quoted = false, quote = "", redirect = "";
	const endWord = () => {
		if (!inWord) return;
		if (/^(?:[0-9]+)?<<-?$/.test(redirect)) {
			const doc = { delimiter: word, tabs: redirect.endsWith("-"), quoted, body: "" };
			pending.push(doc);
			command.documents.push(doc);
		} else if (redirect) command.redirects.push({ operator: redirect, target: dynamic ? "" : word });
		else {
			if (dynamic) command.dynamic.add(command.words.length);
			command.words.push(word);
		}
		word = redirect = "";
		inWord = dynamic = quoted = false;
	};
	const endCommand = (pipe = false) => {
		endWord();
		command.pipe = pipe;
		if (command.words.length || command.redirects.length || command.substitutions.length || command.documents.length) commands.push(command);
		command = newCommand();
		redirect = "";
	};
	const readDocuments = () => {
		for (const doc of pending) {
			const start = i;
			let bodyEnd = input.length;
			while (i < input.length) {
				const newline = input.indexOf("\n", i);
				const end = newline < 0 ? input.length : newline;
				const line = input.slice(i, end);
				const matched = (doc.tabs ? line.replace(/^\t+/, "") : line) === doc.delimiter;
				if (matched) bodyEnd = i;
				i = newline < 0 ? end : end + 1;
				if (matched) break;
			}
			doc.body = input.slice(start, bodyEnd);
		}
		pending.length = 0;
	};
	for (; i < input.length;) {
		const c = input[i], next = input[i + 1];
		if (!quote && c === stop && !groups) break;
		REDIRECT.lastIndex = i;
		const operator = !quote && !inWord ? REDIRECT.exec(input)?.[0] : undefined;
		if (c === "\\" && quote !== "'" && next === "\n") {
			i += 2;
		} else if (c === "\\" && (!quote || (quote === '"' && '$`"\\'.includes(next ?? "")))) {
			word += next ?? "";
			inWord = quoted = true;
			i += 2;
		} else if (c === quote) {
			quote = "";
			i++;
		} else if (quote !== "'" && !/^(?:[0-9]+)?<<-?$/.test(redirect) && depth < 8 &&
			(c === "`" || (c === "$" && next === "(" && input[i + 2] !== "("))) {
			const sub = shellList(input, i + (c === "`" ? 1 : 2), depth + 1, c === "`" ? "`" : ")");
			command.substitutions.push({ word: redirect ? -1 : command.words.length, commands: sub.commands });
			word += c === "`" ? "``" : "$()";
			inWord = dynamic = true;
			i = sub.end + 1;
		} else if (c === "$" && quote !== "'" && !/^(?:[0-9]+)?<<-?$/.test(redirect)) {
			PARAMETER.lastIndex = i;
			const parameter = PARAMETER.exec(input);
			if (parameter) command.parameters.push({ word: redirect ? -1 : command.words.length, name: parameter[0].startsWith("${!") ? "*" : parameter[1] ?? parameter[2] });
			dynamic = inWord = true;
			word += c;
			i++;
		} else if (quote) {
			word += c;
			i++;
		} else if (c === "'" || c === '"') {
			quote = c;
			inWord = quoted = true;
			i++;
		} else if (c === "#" && !inWord) {
			const nextLine = input.indexOf("\n", i);
			i = nextLine < 0 ? input.length : nextLine;
		} else if (operator) {
			redirect = operator;
			i += operator.length;
		} else if (c === "<" || c === ">") {
			endWord(); // retry at the start of a redirect word
		} else if (/[;&|\n()]/.test(c)) {
			const pair = ["&&", "||", "|&"].includes(c + next);
			endCommand(c === "|" && next !== "|");
			i += pair ? 2 : 1;
			if (c === "(") groups++;
			if (c === ")" && groups) groups--;
			if (c === "\n" && pending.length) readDocuments();
		} else if (c === " " || c === "\t") {
			endWord();
			i++;
		} else {
			if (c === "=" && !redirect && !quoted && /^[A-Za-z_]\w*$/.test(word)) command.assignments.add(command.words.length);
			if (c === "$" || c === "`" || /[*?\[]/.test(c)) dynamic = true;
			word += c;
			inWord = true;
			i++;
		}
	}
	endCommand();
	return { commands, end: i };
}

const CONTROL_WORDS = new Set(["if", "then", "elif", "else", "while", "until", "do", "!", "{"]);
export const shellAssignment = (word: string) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(word);
const WRAPPER_VALUES: Record<string, RegExp> = {
	sudo: /^(?:-[ughpCRTtD]|--(?:user|group|host|prompt|chdir|chroot))$/,
	env: /^(?:-[uC]|--(?:unset|chdir))$/,
	xargs: /^(?:-[aEdILnPs]|--(?:arg-file|eof|delimiter|replace|max-lines|max-args|max-procs|max-chars))$/,
	exec: /^-a$/,
	timeout: /^(?:-[ks]|--(?:kill-after|signal))$/,
};

const DOCKER_GLOBAL = /^(?:-[Hl]|--(?:host|context|config|log-level|tlscacert|tlscert|tlskey))$/;
const DOCKER_EXEC = /^(?:-[euw]|--(?:detach-keys|env|env-file|user|workdir))$/;
const DOCKER_RUN = /^(?:-[acehmpluvw]|--(?:add-host|attach|cap-add|cap-drop|cgroup-parent|cidfile|cpus|device|dns|entrypoint|env|env-file|expose|group-add|hostname|label|label-file|log-driver|log-opt|memory|mount|name|network|platform|publish|pull|restart|runtime|security-opt|shm-size|tmpfs|ulimit|user|volume|volumes-from|workdir))$/;
const KUBECTL_OPTIONS = /^(?:-[cnsv]|--(?:as|as-group|as-uid|cache-dir|certificate-authority|client-certificate|client-key|cluster|container|context|kubeconfig|namespace|password|pod-running-timeout|profile|profile-output|request-timeout|server|tls-server-name|token|user|username|v|vmodule))$/;
const SSH_OPTIONS = /^(?:-[BbCcDEeFIiJLlmOopQRSWw])$/;

function afterOptions(words: string[], start: number, values: RegExp): number {
	let i = start;
	while (words[i]?.startsWith("-") && words[i] !== "-") {
		const flag = words[i++];
		if (flag === "--") break;
		if (values.test(flag) || (/^-[it]+[a-z]$/.test(flag) && values.test(`-${flag.at(-1)}`))) i++;
	}
	return i;
}

function containerProgram(words: string[], start: number, tool: string): number | undefined {
	const kubectl = tool === "kubectl", options = kubectl ? KUBECTL_OPTIONS : DOCKER_GLOBAL;
	let verb = afterOptions(words, start + 1, options);
	if (!kubectl && words[verb] === "container") verb++;
	const operation = words[verb];
	if (operation !== "exec" && (kubectl || operation !== "run")) return;
	const flags = kubectl ? KUBECTL_OPTIONS : operation === "run" ? DOCKER_RUN : DOCKER_EXEC;
	const target = afterOptions(words, verb + 1, flags);
	if (!words[target]) return;
	// kubectl accepts flags after the pod name, with -- marking the remote command.
	const next = kubectl ? afterOptions(words, target + 1, flags) : target + (words[target + 1] === "--" ? 2 : 1);
	if (words[next]) return next;
}

/** The command actually invoked after literal assignments and supported wrappers. */
export function shellProgram(words: string[]): number {
	let k = 0;
	while (k < words.length) {
		const word = words[k], head = basename(word);
		if (shellAssignment(word) || CONTROL_WORDS.has(word)) { k++; continue; }
		if (head === "rtk" && words[k + 1] === "proxy") { k += 2; continue; }
		if (head === "docker" || head === "kubectl") {
			const remote = containerProgram(words, k, head);
			if (remote !== undefined) { k = remote; continue; }
		}
		if (!WRAPPERS.has(head)) break;
		let next = k + 1;
		while (words[next]?.startsWith("-")) {
			const flag = words[next++];
			if (flag === "--") break;
			if (head === "command" && /^-[Vv]$/.test(flag)) return words.length;
			if (WRAPPER_VALUES[head]?.test(flag)) next++;
		}
		if (head === "timeout") next++;
		if (head === "env") {
			while (words[next] && shellAssignment(words[next])) next++;
			if (next >= words.length) break; // env without a wrapped command is itself executable
		}
		k = next;
	}
	return Math.min(k, words.length);
}

/** Options of supported shell interpreters that take a command string. */
function shellScriptIndex(words: string[]): number {
	if (!SHELLS.has(basename(words[0] ?? ""))) return -1;
	for (let i = 1; /^[+-]./.test(words[i] ?? "") && words[i] !== "--"; i++) {
		if (/^-[a-z]*c[a-z]*$/.test(words[i])) return i + 1;
		if (["-o", "+o", "-O", "+O"].includes(words[i])) i++;
	}
	return -1;
}

function classify(args: string[], extraReadOnly: ReadonlySet<string>): { path: string; readOnly: boolean } | null {
	if (args.length === 0 || args.some(a => HELP_FLAGS.has(a))) return null;
	const positional = args.filter(a => !a.startsWith("-"));
	if (positional[0] === "prologue" && positional.length > 1 && positional[1] !== "interpret") {
		return { path: `prologue ${positional[1] ?? ""}`.trim(), readOnly: false };
	}
	const at = positional.indexOf("chronicle");
	if (at === -1) return null; // not the chronicle group: local-only, not guarded
	if (at !== 0) return { path: positional.join(" "), readOnly: false }; // options before the path: fail closed
	const sub = positional.slice(1);
	for (let n = 1; n <= Math.min(sub.length, 2); n++) {
		const path = sub.slice(0, n).join(" ").toLowerCase();
		if (CHRONICLE_READ_ONLY.has(path) || extraReadOnly.has(path)) return { path: `chronicle ${sub.slice(0, n).join(" ")}`, readOnly: true };
	}
	return { path: `chronicle ${sub.slice(0, 2).join(" ")}`.trim(), readOnly: false };
}

export function heredocExpansions(doc: HereDocument): ShellCommand[] {
	if (doc.quoted) return [];
	const expansion = newCommand(), commands = [expansion];
	for (let i = 0; i < doc.body.length; i++) {
		const c = doc.body[i];
		if (c === "\\") i++;
		else if (c === "`" || (c === "$" && doc.body[i + 1] === "(" && doc.body[i + 2] !== "(")) {
			const sub = shellList(doc.body, i + (c === "`" ? 1 : 2), 1, c === "`" ? "`" : ")");
			commands.push(...sub.commands);
			i = sub.end;
		} else if (c === "$") {
			PARAMETER.lastIndex = i;
			const parameter = PARAMETER.exec(doc.body);
			if (parameter) expansion.parameters.push({ word: -1, name: parameter[0].startsWith("${!") ? "*" : parameter[1] ?? parameter[2] });
		}
	}
	return commands;
}

const programWords = (command: ShellCommand) => command.words.slice(shellProgram(command.words));
const documentReader = (command: ShellCommand) => ["cat", "tee"].includes(basename(programWords(command)[0] ?? ""));
const outputRedirect = ({ operator }: Redirect) => operator.includes(">");
function pipedDocuments(command: ShellCommand | undefined): HereDocument[] {
	return command && documentReader(command) && !command.redirects.some(outputRedirect) ? command.documents : [];
}

const documentPath = (path: string) => path.replace(/^\.\//, "");
function stdinSource(commands: ShellCommand[], index: number, files: Map<string, string>): string | undefined {
	const command = commands[index], previous = commands[index - 1];
	const input = command.redirects.findLast(r => /^(?:0)?<(?:<<)?$/.test(r.operator));
	if (input) return input.operator.endsWith("<<<") ? input.target : files.get(documentPath(input.target));
	return command.documents.at(-1)?.body ?? (previous?.pipe ? pipedDocuments(previous).at(-1)?.body : undefined);
}

function shellFile(args: string[]): string | undefined {
	let i = 1;
	for (; /^[+-]./.test(args[i] ?? ""); i++) {
		if (args[i] === "--") return args[i + 1];
		if (/^-[a-z]*s[a-z]*$/.test(args[i])) return;
		if (["-o", "+o", "-O", "+O"].includes(args[i])) i++;
	}
	return args[i] === "-" ? undefined : args[i];
}

function gitRunsShell(cmd: string[]): boolean {
	const [, ...args] = cmd;
	const isShell = (word: string) => SHELLS.has(basename(word));
	if (args[0] === "bisect" && args[1] === "run" || args[0] === "submodule" && args[1] === "foreach") return isShell(args[2] ?? "");
	if (args[0] === "rebase") return args.some((word, i) => {
		const code = word === "-x" || word === "--exec" ? args[i + 1] : word.startsWith("--exec=") ? word.slice(7) : "";
		return isShell(code?.split(/\s/, 1)[0] ?? "");
	});
	return args.some((word, i) => word === "-c" && /^(?:alias\.[\w-]+|core\.pager)=!?[^\s]+$/.test(args[i + 1] ?? "")
		&& isShell(args[i + 1].slice(args[i + 1].indexOf("=") + 1).replace(/^!/, "")));
}

// Recognize literal commands handed to a shell by Python, not arbitrary interpreter prose.
function pythonShellSource(script: string | undefined): string | undefined {
	const calls = [...(script ?? "").matchAll(/^[\t ]*os\.system\(\s*(["'])([^\n]*?)\1\s*\)/gm)];
	return calls.length ? calls.map(call => call[2]).join("\n") : undefined;
}

function sshSource(cmd: string[], stdin: () => string | undefined): string | undefined {
	const remote = cmd.slice(afterOptions(cmd, 1, SSH_OPTIONS) + 1);
	if (!remote.length) return stdin();
	const text = remote.join(" "), list = shellCommands(text);
	const argv = list.length === 1 ? programWords(list[0]) : [];
	const shellOnStdin = SHELLS.has(basename(argv[0] ?? "")) && shellScriptIndex(argv) < 0 && !shellFile(argv);
	return shellOnStdin ? stdin() : text;
}

function xargsReplacement(wrappers: string[], operand: string): boolean {
	if (basename(wrappers[0] ?? "") !== "xargs") return false;
	return wrappers.some((word, i) => word === `-I${operand}` || word === `--replace=${operand}`
		|| (["-I", "--replace"].includes(word) && wrappers[i + 1] === operand));
}

function commandString(command: ShellCommand, start: number, script: string | undefined, operand: number, stdin: () => string | undefined): string | undefined {
	if (script && xargsReplacement(command.words.slice(0, start), script)) return stdin();
	if (script !== "$()" && script !== "``") return script;
	const sub = command.substitutions.find(s => s.word === start + operand);
	return sub?.commands.length === 1 ? pipedDocuments(sub.commands[0]).at(-1)?.body : undefined;
}

function rememberDocument(command: ShellCommand, args: string[], files: Map<string, string>): void {
	const body = command.documents.at(-1)?.body;
	if (body === undefined) return;
	const paths = command.redirects.filter(outputRedirect).map(r => r.target);
	if (basename(args[0] ?? "") === "tee") paths.push(...args.slice(1).filter(arg => !arg.startsWith("-")));
	for (const path of paths.filter(Boolean)) files.set(documentPath(path), body);
}

/** Text passed as shell source, or written literally and subsequently invoked as a script. */
export function shellSource(commands: ShellCommand[], index: number, files: Map<string, string>): string | undefined {
	const command = commands[index], start = shellProgram(command.words), cmd = command.words.slice(start), head = basename(cmd[0] ?? "");
	const stdin = () => stdinSource(commands, index, files);
	if (head === "ssh") return sshSource(cmd, stdin);
	if (head === "git" && gitRunsShell(cmd)) return stdin();
	if (/^python(?:\d+(?:\.\d+)?)?$/.test(head)) {
		const mode = cmd.findIndex((arg, i) => i > 0 && ["-", "-c"].includes(arg));
		return pythonShellSource(cmd[mode] === "-c" ? cmd[mode + 1] : mode >= 0 || cmd.length === 1 ? stdin() : undefined);
	}
	const c = shellScriptIndex(cmd);
	if (c >= 0) return commandString(command, start, cmd[c], c, stdin);
	if (head === "eval") return commandString(command, start, cmd.slice(1).join(" "), 1, stdin);
	if (SHELLS.has(head)) {
		const file = shellFile(cmd);
		return file ? files.get(documentPath(file)) : stdin();
	}
	if ([".", "source"].includes(head)) return files.get(documentPath(cmd[1] ?? ""));
	rememberDocument(command, cmd, files);
	return files.get(documentPath(cmd[0] ?? ""));
}

function classifyShellList(commands: ShellCommand[], depth: number, extra: ReadonlySet<string>, found: CratisInvocation[]): void {
	if (depth > 8) return;
	const files = new Map<string, string>();
	for (const [index, command] of commands.entries()) {
		const cmd = programWords(command);
		for (const sub of command.substitutions) classifyShellList(sub.commands, depth + 1, extra, found);
		for (const doc of command.documents) classifyShellList(heredocExpansions(doc), depth + 1, extra, found);
		const source = shellSource(commands, index, files);
		if (source) classifyShellList(shellCommands(source), depth + 1, extra, found);
		if (basename(cmd[0] ?? "") === "cratis") {
			const verdict = classify(cmd.slice(1), extra);
			if (verdict) found.push({ text: cmd.join(" "), ...verdict });
		}
	}
}

/** Find every `cratis chronicle` invocation in command position and classify it. */
export function classifyCratisInvocations(command: string, depth = 0, extraReadOnly: readonly string[] = []): CratisInvocation[] {
	const found: CratisInvocation[] = [];
	if (depth <= 4 && /cratis/i.test(command)) {
		classifyShellList(shellCommands(command), depth, new Set(extraReadOnly.map(normalizePath)), found);
	}
	return found;
}

function activeContext(): Promise<string> {
	return new Promise(resolve => {
		execFile("cratis", ["context", "show", "-o", "plain"], { timeout: 8000, maxBuffer: 65536 }, (error, stdout) => {
			if (error) return resolve("(could not read the active context)");
			// Never display secrets embedded in connection strings.
			resolve(stdout.trim().replace(/(chronicle:\/\/[^:@\s]+:)[^@\s]+@/g, "$1***@").slice(0, 1500));
		});
	});
}

const UNREADABLE_CONTEXT = "(could not read the active context)";

export interface ProductionConfig {
	contexts: string[];
	clientIds: string[];
	hosts: string[];
	portForwardIsProduction: boolean;
	/** Extra read-only `chronicle` paths (first 1-2 words, case-insensitive), merged with the built-in list. */
	extraReadOnly: string[];
}
export const DEFAULT_PRODUCTION_CONFIG: ProductionConfig = {
	contexts: ["prod-studio", "post-deploy-check-*", "ro-verify-*", "ro-diag-*", "ro-check-*", "ro-survey-*", "ro-hierarchy-*", "ro-s677", "l3c-*", "l31-ro-*", "diag-*"],
	clientIds: ["cratis-studio"],
	hosts: ["upcloudlb.com", "studio-production"],
	portForwardIsProduction: true,
	extraReadOnly: [],
};

/** Readers for the production rules; tests replace these. */
export const productionSources = {
	/** Raw text of the production list; throws when it cannot be read. */
	readConfig: (env: NodeJS.ProcessEnv = process.env): string =>
		readFileSync(env.PI_CRATIS_PRODUCTION_FILE ?? join(homedir(), ".pi", "agent", "cratis-production.json"), "utf8"),
	/** Raw text of ~/.cratis/config.json; throws when it cannot be read. */
	readCratisConfig: (env: NodeJS.ProcessEnv = process.env): string =>
		readFileSync(env.PI_CRATIS_CONFIG_FILE ?? join(homedir(), ".cratis", "config.json"), "utf8"),
	/** `ps -Ao args`, bounded to 3 s; throws/rejects on failure. */
	readProcessList: (): Promise<string> => new Promise((resolve, reject) => {
		execFile("ps", ["-Ao", "args"], { timeout: 3000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => error ? reject(error) : resolve(String(stdout)));
	}),
};

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(v => typeof v === "string");

/** Read the production list at every check (no cache); fall back to the defaults, logging one line. */
export function loadProductionConfig(): ProductionConfig {
	try {
		const parsed = JSON.parse(productionSources.readConfig());
		if (isStrings(parsed?.contexts) && isStrings(parsed?.clientIds) && isStrings(parsed?.hosts) && typeof parsed?.portForwardIsProduction === "boolean"
			&& (parsed.extraReadOnly === undefined || isStrings(parsed.extraReadOnly))) {
			return { contexts: parsed.contexts, clientIds: parsed.clientIds, hosts: parsed.hosts, portForwardIsProduction: parsed.portForwardIsProduction, extraReadOnly: parsed.extraReadOnly ?? [] };
		}
		orchLog("cratis", "config", "cratis-production.json has an invalid shape; using built-in production defaults");
	} catch {
		orchLog("cratis", "config", "cratis-production.json is missing or invalid; using built-in production defaults");
	}
	return DEFAULT_PRODUCTION_CONFIG;
}

/** Local ports of running `kubectl port-forward` processes, or undefined when they cannot be listed. */
export async function forwardedPorts(): Promise<number[] | undefined> {
	let list: string;
	try { list = await productionSources.readProcessList(); } catch { return undefined; }
	const ports: number[] = [];
	for (const line of list.split("\n")) {
		if (!/(?:^|[\s/])kubectl\s/.test(line) || !/\sport-forward(?:\s|$)/.test(line)) continue;
		for (const word of line.split(/\s+/).slice(1)) {
			const match = /^(\d+)(?::\d+)?$/.exec(word);
			if (match) ports.push(Number(match[1]));
		}
	}
	return ports;
}

export interface NamedContext { server?: string; clientId?: string }
/** `contexts[name]` of ~/.cratis/config.json; null when the file or the context cannot be read. */
export function lookupCratisContext(name: string): NamedContext | null {
	try {
		const contexts = JSON.parse(productionSources.readCratisConfig())?.contexts;
		const key = contexts && typeof contexts === "object" ? Object.keys(contexts).find(k => k === name) ?? Object.keys(contexts).find(k => k.toLowerCase() === name.toLowerCase()) : undefined;
		const entry = key === undefined ? undefined : contexts[key];
		if (!entry || typeof entry !== "object") return null;
		return { server: typeof entry.server === "string" ? entry.server : undefined, clientId: typeof entry.clientId === "string" ? entry.clientId : undefined };
	} catch { return null; }
}

function globMatches(patterns: string[], value: string): string | undefined {
	return patterns.find(p => new RegExp(`^${p.split("*").map(x => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "i").test(value));
}

/**
 * Production check for a state-changing command (callers never ask for read-only ones). The target is the
 * invocation text (incl. --server / --context, inline CHRONICLE_CONNECTION_STRING), the process environment
 * and the active context. `named` is the looked-up `--context` (null = not defined, cannot be ruled out). `ports` are the local kubectl port-forward ports (undefined = unknown).
 * An unreadable context cannot be checked and is denied (immediately, never prompted).
 */
export function productionTarget(
	target: string, context: string, env: NodeJS.ProcessEnv = process.env,
	config: ProductionConfig = DEFAULT_PRODUCTION_CONFIG, ports?: number[], named?: NamedContext | null,
): string | undefined {
	if (context === UNREADABLE_CONTEXT) return "the active cratis context could not be read, so a production target cannot be ruled out";
	const production = /(?:^|[^a-z0-9])prod(?:uction)?(?:[^a-z0-9]|$)/i;
	if (production.test(target)) return "the command names a production target";
	if (production.test(env.CHRONICLE_CONNECTION_STRING ?? "")) return "CHRONICLE_CONNECTION_STRING names a production target";
	if (production.test(context)) return "the active cratis context is a production context";

	const word = (re: RegExp, text: string) => re.exec(text)?.[1];
	const explicitContext = word(/--context(?:=|\s+)["']?([^\s"']+)/, target);
	const activeName = word(/^\s*context:\s*(\S+)/im, context);
	const contextName = explicitContext ?? activeName;
	const listed = contextName === undefined ? undefined : globMatches(config.contexts, contextName);
	if (listed !== undefined) return `context ${contextName} is listed in cratis-production.json`;

	if (explicitContext !== undefined && named === null) return `context ${explicitContext} is not defined in ~/.cratis/config.json, so a production target cannot be ruled out`;

	const clientId = word(/--client-id(?:=|\s+)["']?([^\s"']+)/, target) ?? named?.clientId ?? (explicitContext === undefined ? word(/^\s*client id:\s*(\S+)/im, context) : undefined);
	if (clientId !== undefined && config.clientIds.some(c => c.toLowerCase() === clientId.toLowerCase())) return `client id ${clientId} is listed in cratis-production.json`;

	const flagServer = word(/--server(?:=|\s+)["']?([^\s"']+)/, target);
	const inlineServer = word(/(chronicle:\/\/[^\s"']+)/, target);
	const envServer = env.CHRONICLE_CONNECTION_STRING || undefined;
	const activeServer = explicitContext === undefined ? word(/^\s*server:\s*(\S+)/im, context) : named?.server;
	const servers = [target, envServer ?? "", activeServer ?? ""].join("\n").toLowerCase();
	const host = config.hosts.find(h => h && servers.includes(h.toLowerCase()));
	if (host !== undefined) return `host ${host} (cratis-production.json) appears in the target server`;

	if (config.portForwardIsProduction && ports && ports.length > 0) {
		const effective = flagServer ?? inlineServer ?? envServer ?? activeServer;
		const port = effective === undefined ? undefined : /(?:localhost|127\.0\.0\.1|\[::1\]):(\d+)/i.exec(effective)?.[1];
		if (port !== undefined && ports.includes(Number(port))) return `localhost:${port} is the local port of a running kubectl port-forward (production via cratis-production.json)`;
	}
	return undefined;
}

async function productionCheck(target: string, context: string, config: ProductionConfig): Promise<string | undefined> {
	const ports = config.portForwardIsProduction ? await forwardedPorts() : undefined;
	const explicit = /--context(?:=|\s+)["']?([^\s"']+)/.exec(target)?.[1];
	return productionTarget(target, context, process.env, config, ports, explicit === undefined ? undefined : lookupCratisContext(explicit));
}

const PRODUCTION_DENIAL_GUIDANCE =
	"No production approval path is available in this mode. Do not retry or work around this. " +
	"Report the exact command, the target server/context, what it will change and why to the user (or L0), who can run it.";

/** The confirmation switch cannot authorize production writes (including headless sessions). */
async function withoutConfirmation(risky: CratisInvocation[], command: string, config: ProductionConfig, ctx: ExtensionContext) {
	const target = [...risky.map(i => i.text), ...(command.match(/CHRONICLE_CONNECTION_STRING=\S+/g) ?? [])].join(" ");
	const production = await productionCheck(target, await activeContext(), config);
	if (production) return {
		block: true,
		reason:
			`cratis-cli-guard: state-changing cratis command(s) denied on production (/guards off cratis does not cover production). Matched rule: ${production}.\n${risky.map(i => `  ${i.text}`).join("\n")}\n` +
			PRODUCTION_DENIAL_GUIDANCE,
	};
	if (ctx.hasUI) ctx.ui.notify(`cratis-cli-guard off: allowed '${risky.map(i => i.text).join("; ").replace(/\s+/g, " ").slice(0, 180)}'`, "info");
	return undefined;
}

/** Test seam: how the Cratis store-mutations script is run. */
export let cratisRunner: CratisRunner = spawnRunner;
export function setCratisRunner(run: CratisRunner): void { cratisRunner = run; }

export default function (pi: ExtensionAPI) {
	const guard = (envelopeToolName: string) => shellGuard(async (event, ctx, executionCwd) => {
		if (event.toolName !== "bash") return undefined;
		const command = String((event.input as { command?: unknown }).command ?? "");
		if (!/cratis/.test(command)) return undefined;

		const config = /chronicle/.test(command) ? loadProductionConfig() : DEFAULT_PRODUCTION_CONFIG;
		const cratis = { run: cratisRunner, tools: () => pi.getAllTools() };
		const cratisActive = cratisHookActive("store-mutations", cratis);
		const invocations = classifyCratisInvocations(command, 0, [...config.extraReadOnly, ...(cratisActive ? cratisReadOnlyCommands(cratis) ?? [] : [])]);
		let risky = invocations.filter(i => !i.readOnly);
		if (risky.length === 0) {
			// Read-only commands are never production-checked or prompted; in orchestration they are logged.
			if (invocations.length > 0 && isOrchestrated(process.env, ctx.cwd)) orchLog("cratis", "allow", `read-only: ${invocations.map(i => i.text).join("; ")}`);
			return undefined;
		}
		if (isGuardOff("cratis")) return withoutConfirmation(risky, command, config, ctx);

		if (cratisActive) {
			// Only direct bash events are covered by the Cratis Pi bridge.
			const covered = risky.filter(i => i.path.startsWith("chronicle"));
			const verdict = covered.length > 0 ? cratisVerdict("store-mutations", executionCwd, command, cratis) : "none";
			if (verdict === "blocked" && envelopeToolName !== "bash") return {
				block: true,
				reason: "cratis-cli-guard: the Cratis hook denied this command.",
			};
			if (verdict !== "none") risky = risky.filter(i => !covered.includes(i));
			if (verdict === "switch") {
				// A human lifted the Cratis block; the production check is the part Cratis does not have.
				const target = [...covered.map(i => i.text), ...(command.match(/CHRONICLE_CONNECTION_STRING=\S+/g) ?? [])].join(" ");
				const production = await productionCheck(target, await activeContext(), config);
				if (production) return {
					block: true,
					reason:
						`cratis-cli-guard: state-changing cratis command(s) denied on production (CRATIS_HOOKS_ALLOW_STORE_MUTATIONS does not cover production). Matched rule: ${production}.\n${covered.map(i => `  ${i.text}`).join("\n")}\n` +
						PRODUCTION_DENIAL_GUIDANCE,
				};
			}
			if (risky.length === 0) return undefined;
		}

		const list = risky.map(i => `  ${i.text}`).join("\n");
		if (isOrchestrated(process.env, ctx.cwd)) {
			// Orchestration: never prompt. Allow and log, except production writes (denied at once).
			const context = await activeContext();
			const target = [...risky.map(i => i.text), ...(command.match(/CHRONICLE_CONNECTION_STRING=\S+/g) ?? [])].join(" ");
			const production = await productionCheck(target, context, config);
			const detail = `${risky.map(i => i.text).join("; ")} | context: ${context.replace(/\s+/g, " ").slice(0, 300)}`;
			if (production) {
				orchLog("cratis", "deny", detail);
				return {
					block: true,
					reason:
						`cratis-cli-guard: state-changing cratis command(s) denied on production (read-only list: ${readOnlyList(config.extraReadOnly).join(", ")}); ask L0. Matched rule: ${production}.\n${list}\n` +
						PRODUCTION_DENIAL_GUIDANCE + " Non-production targets run without a prompt.",
				};
			}
			orchLog("cratis", "allow", detail);
			if (ctx.hasUI) ctx.ui.notify(`cratis-cli-guard (orchestration): allowed '${risky.map(i => i.text).join("; ").replace(/\s+/g, " ").slice(0, 180)}'`, "info");
			return undefined;
		}
		if (!ctx.hasUI) {
			return {
				block: true,
				reason:
					`cratis-cli-guard: state-changing or unrecognised cratis command(s) blocked without a UI:\n${list}\n` +
					"Do not retry or work around this. Report the exact command, the target server/context, " +
					"what it will change and why to the user. For interactive approval, the user can select 'Yes, run it' " +
					"in the cratis confirmation prompt in a non-orchestrated Pi session.",
			};
		}

		const context = await activeContext();
		const target = [...risky.map(i => i.text), ...(command.match(/CHRONICLE_CONNECTION_STRING=\S+/g) ?? [])].join(" ");
		const production = context === UNREADABLE_CONTEXT ? undefined : await productionCheck(target, context, config);
		const { choice, timedOut } = await guardSelect(ctx.ui, "cratis",
			`⚠️ cratis command that may change state:\n\n${list}\n\n` + (production ? `🚨 PRODUCTION: ${production}\n\n` : "") + `Active context:\n${context}\n\n` +
				"Check the target (--server / CHRONICLE_CONNECTION_STRING override the context). Run it?",
			["No", "Yes, run it"], "deny", { cwd: ctx.cwd },
		);
		if (timedOut) return {
			block: true,
			reason:
				`cratis-cli-guard: no answer to the confirmation within 60 s, so this command was not run:\n${list}\n` +
				"Do not retry in a loop. Report the exact command, the target server/context and why, so the user can run or approve it.",
		};
		if (choice !== "Yes, run it") return { block: true, reason: "cratis-cli-guard: the user declined this cratis command." };
		return undefined;
	});
	pi.on("tool_call", (event, ctx) => guard(event.toolName)(event, ctx));
}
