/**
 * secret-mask — block credential dumpers and redact text before session storage.
 * Optional ~/.pi/agent/secret-mask.json (re-read per event): enabled=true, scope="all",
 * blockCommands=true, redactResults=true, redactInput=true, allowlist=[]. Scope uses
 * output-cap's all/main/subagents/off roles. Invalid/missing config keeps safe defaults.
 * allowlist entries are regex strings tested against a candidate redaction VALUE only
 * (e.g. ^L13-LOCAL-FAKE); a match exempts that value, NEVER command blocking. Invalid
 * expressions are ignored. Keep this list narrow; its expressions are operator-trusted.
 * Layering with the Cratis hooks: where the repository has cratis-guard-secrets.sh and the Cratis Pi extension
 * (lib/cratis-hooks-detect.ts: its `cratis_quality_gate` tool must be registered in this Pi process from the extension under process.cwd(), so an untrusted project's hooks never count), a command this extension
 * would block is first put to that script (3 s, same script, cwd and payload as the Cratis extension). If Cratis blocks it, this extension stands down: one block, one message. If Cratis allows
 * it (patterns only this extension knows, e.g. helm/op/security) or cannot say (spawn error, timeout), this extension
 * blocks as before. CRATIS_HOOKS_ALLOW_SECRET_READS=1 (set where the harness starts) stands this extension down too.
 * Redaction always stays on. Elsewhere blocking is unchanged.
 * /guards off secrets disables blocking only, NOT redaction. enabled:false disables these
 * handlers, including output-cap pre-masking of offloads. redactResults/redactInput and scope
 * are explicit operator controls, not guard switches.
 * Notifications require rotation: masking does not revoke a credential or erase history.
 * Only text parts <= 2 MiB are scanned; non-text parts, split/encoded/unknown secrets,
 * tool arguments, tool details, streaming updates and user_bash (!/!!) output are not covered
 * (user_bash only exposes the command before execution). output-cap masks before offload;
 * oversized offloads are omitted. PEM/Secret sections over 64 KiB are conservatively hidden.
 * Command matching is limited to literal invocations and selected shell projections, not full shell evaluation.
 * Logs contain counts/kinds only, never commands or credential values.
 */
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { isIP } from "node:net";
import { shellGuard } from "./shell-invocations.ts";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { hasOpaqueRunner, heredocExpansions, shellCommands, shellProgram, shellSources } from "../extensions/cratis-cli-guard.ts";
import type { Redirect, ShellCommand } from "../extensions/cratis-cli-guard.ts";
import { isGuardOff } from "./guards.ts";
import { MAX_FINDINGS, resultNotice } from "./secret-mask-diagnostics.ts";
import type { Finding } from "./secret-mask-diagnostics.ts";
import { cratisVerdict, spawnRunner } from "./cratis-hooks-detect.ts";
import { guardSelect, isOrchestrated, orchLog } from "./orchestration.ts";
import { logError, processRoles, scopeAllows } from "./output-cap.ts";
import type { CratisRunner, ToolLister } from "./cratis-hooks-detect.ts";
import type { Role, Scope } from "./output-cap.ts";

export interface Config {
	enabled: boolean;
	scope: Scope;
	blockCommands: boolean;
	redactResults: boolean;
	redactInput: boolean;
	allowlist: string[];
}
export const DEFAULTS: Config = {
	enabled: true, scope: "all", blockCommands: true, redactResults: true, redactInput: true, allowlist: [],
};
export const MAX_BYTES = 2 * 1024 * 1024;
export const INPUT_NOTICE = "secret-mask: a credential was removed from your message before it was stored. Rotate it.";
const WITHHELD_KIND = "withheld:oversized";
const WITHHELD_NOTICE = "[secret-mask] Text withheld: oversized (exceeds the 2 MiB secret-scan limit); request smaller parts.";
export const RUN_ANYWAY = "Run anyway (output will still be redacted)";

export function parseConfig(raw: unknown): Config {
	const config = { ...DEFAULTS, allowlist: [] as string[] };
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return config;
	const values = raw as Record<string, unknown>;
	for (const key of ["enabled", "blockCommands", "redactResults", "redactInput"] as const) {
		if (typeof values[key] === "boolean") config[key] = values[key];
	}
	if (["all", "main", "subagents", "off"].includes(String(values.scope))) config.scope = values.scope as Scope;
	if (Array.isArray(values.allowlist)) config.allowlist = values.allowlist.filter((v): v is string => typeof v === "string");
	return config;
}

export function loadConfig(file = join(homedir(), ".pi", "agent", "secret-mask.json")): Config {
	try { return parseConfig(JSON.parse(readFileSync(file, "utf8"))); }
	catch { return parseConfig(undefined); }
}

export interface Rule { name: string; alternative: string }
const rule = (name: string, alternative: string): Rule => ({ name, alternative });
const RESOURCE = /(?:^|\s)(?:pods?|po|deploy|deployments?|sts|statefulsets?|ds|daemonsets?|cronjobs?|jobs?|secrets?|configmaps?|cm)(?=[\s/,]|$)/;
const FILE = /(?:^|[\s/<>'"])(?:[^\s'";|]*\/)?(?:kubeconfig[^\s'";|]*|\.env(?:\.[^\s'";|]*)?|[^\s/'";|]*\.(?:pem|key|pfx|ppk)|id_[^\s'";|]*|\.netrc|\.npmrc|auth\.json|[^\s/'";|]*secrets[^\s/'";|]*\.(?:json|ya?ml))(?=[\s'";|)]|$)|(?:\.kube\/(?:config|\*)|\.aws\/credentials|\.docker\/config\.json)(?=[\s'";|)]|$)/i;
const ENVIRONMENT = rule("environment", "Name the non-secret variable you need instead of dumping the environment.");
const DUMPERS: [RegExp, Rule][] = [
	[/^helm get (?:values|manifest|all)\b/, rule("helm-get", "Use `helm status RELEASE` or request a single non-secret field instead of values/manifests.")],
	[/^gh (?:secret (?:list|get)\b|api\b.*\/actions\/secrets\b|auth token\b)/, rule("github-secrets", "Use `gh auth status` or request only non-secret repository metadata.")],
	[/^vault (?:read|kv get|token lookup)\b/, rule("vault", "Use `vault kv metadata get PATH` for metadata, not secret values.")],
	[/^pulumi\b.* --show-secrets\b/, rule("pulumi-secrets", "Omit `--show-secrets` so Pulumi keeps secret values encrypted.")],
	[/^az keyvault secret (?:show|list)\b/, rule("azure-keyvault", "Request only a non-secret field with `--query id -o tsv` instead of dumping secrets.")],
	[/^aws secretsmanager get-secret-value\b/, rule("aws-secretsmanager", "Use `aws secretsmanager describe-secret --secret-id ID` for metadata.")],
	[/^aws ssm get-parameters?\b.* --with-decryption\b/, rule("aws-ssm", "Omit `--with-decryption` and request only parameter metadata.")],
	[/^gcloud secrets versions access\b/, rule("gcloud-secrets", "Use `gcloud secrets versions describe VERSION --secret=NAME` for metadata.")],
	[/^op (?:read|item get)\b/, rule("onepassword", "Use `op item list --fields id,title` for metadata instead of item contents.")],
	[/^security find-(?:generic|internet)-password\b.* -w\b/, rule("keychain-password", "Omit `-w` and request only non-secret keychain metadata.")],
];
const CAPTURABLE = /^(?:op read|gh auth token|az keyvault secret (?:show|list)|vault (?:read|kv get|token lookup)|aws (?:secretsmanager get-secret-value|ssm get-parameters?)|gcloud secrets versions access|security find-(?:generic|internet)-password)\b/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ENV_FILE = /\/proc\/(?:self|\d+|\*)\/environ\b/;
const READERS = new Set(["cat", "less", "head", "tail", "bat", "more"]);

function optionValues(args: string[], long: string, short?: string): string[] {
	const values: string[] = [];
	for (let i = 0; i < args.length && args[i] !== "--"; i++) {
		const arg = args[i];
		if (arg === long || arg === short) values.push(args[++i] ?? "");
		else if (arg.startsWith(`${long}=`)) values.push(arg.slice(long.length + 1));
		else if (short && arg.startsWith(short)) values.push(arg.slice(short.length).replace(/^=/, ""));
	}
	return values;
}

function kubectlRule(args: string[]): Rule | undefined {
	const part = args.join(" ");
	if (/\bconfig view\b/.test(part) && args.some(arg => /^--raw(?:=|$)/.test(arg))) return rule("kubectl-config-raw", "Omit `--raw` and request non-secret context names with `kubectl config get-contexts -o name`.");
	const operation = /\b(get|describe)\b([\s\S]*)/.exec(part);
	if (!operation || !RESOURCE.test(operation[2])) return;
	const secret = operation[1] === "get" && /(?:^|\s)secrets?(?=[\s/,]|$)/.test(operation[2]);
	const outputs = optionValues(args, "--output", "-o");
	const full = outputs.some(output => /^(?:json|yaml)$/.test(output));
	const secretDump = secret && (outputs.some(output => output !== "name" && output !== "custom-columns=NAME:.metadata.name")
		|| args.some(a => /^--template(?:=|$)/.test(a)));
	const envProjection = outputs.some(output => /^jsonpath/.test(output)) && /\.\.?env\b/.test(part);
	if (secretDump || envProjection || operation[1] === "describe" || (!secret && full)) return rule("kubectl-credentials",
		"Use `-o name` or `-o custom-columns=NAME:.metadata.name` for Secret metadata; for non-secret resources project only the field you need.");
}

function grepCount(args: string[]): boolean {
	return args.length === 2 && ["-c", "--count"].includes(args[0]) && !args[1].startsWith("-");
}
function envCount(commands: ShellCommand[], index: number): boolean {
	const source = commands[index], filter = source.pipe ? commands[index + 1] : undefined;
	if (!filter || source.redirects.length || filter.redirects.length || filter.dynamic.size) return false;
	const [name, ...args] = filter.words;
	// Line-based name filters can print continuation lines from multiline values.
	return (name === "grep" && grepCount(args)) || (name === "wc" && args.length === 1 && args[0] === "-l");
}

function environmentRule(name: string, args: string[], call: ShellCommand, projection: boolean): Rule | undefined {
	if (name === "env" || name === "printenv") {
		if (args.some(a => a === "--help" || a === "--version")) return;
		if (projection) return;
		const names = args.filter(a => !["--", "-0", "--null"].includes(a));
		if (name === "printenv" && names.length && names.every(a => ENV_NAME.test(a))) {
			const discarded = call.redirects.length === 1 && /^(?:1)?>>?$/.test(call.redirects[0].operator) && call.redirects[0].target === "/dev/null";
			if (discarded || names.every(a => !isSecretKey(a))) return;
		}
		return ENVIRONMENT;
	}
	if ((name === "set" && !args.length) || (name === "export" && args.includes("-p"))
		|| (name === "declare" && args.length === 1 && /^-[A-Za-z]*[xp]/.test(args[0]))) return ENVIRONMENT;
	if ((READERS.has(name) || name === "grep") && args.some(a => ENV_FILE.test(a))) return ENVIRONMENT;
	if (call.redirects.some(r => r.operator.endsWith("<") && ENV_FILE.test(r.target))) return ENVIRONMENT;
}

function credentialFileRule(name: string, args: string[], redirects: Redirect[]): Rule | undefined {
	const recursive = name === "grep" && args.some(a => /^(?:-[A-Za-z]*[rR][A-Za-z]*|--recursive)$/.test(a));
	if (recursive) {
		const pattern = args.find(a => !a.startsWith("-") || a.startsWith("--regexp="))?.replace(/^--regexp=/, "") ?? "";
		if (/^(?:export\s+)?[A-Z_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|PWD|API_?KEY|ACCESS_?KEY|PRIVATE_?KEY|CREDENTIALS?|CONNECTION_?STRING)[A-Z_]*=/.test(pattern)) {
			return rule("credential-search", "Search for a specific non-secret key instead of recursively printing credential assignments.");
		}
	}
	const readsFiles = READERS.has(name) || recursive;
	const base64Decode = name === "base64" && args.some(a => ["-d", "-D", "--decode"].includes(a));
	const credentialInput = redirects.some(r => /^(?:[0-9]+)?<>?$/.test(r.operator) && FILE.test(r.target));
	if ((readsFiles && args.some(a => FILE.test(a))) || ((readsFiles || base64Decode) && credentialInput)) {
		return rule("credential-file", "Request a non-secret field or file metadata (`ls -l PATH`); do not print credential files.");
	}
}

function dockerFieldOnly(format: string): boolean {
	const field = /^\{\{-?\s*((?:\.[A-Za-z]\w*)+)\s*-?\}\}$/.exec(format)?.[1];
	return !!field && !/\.(?:Env(?:\.|$)|(?:Container)?Config$)/.test(field);
}

function dockerRule(args: string[]): Rule | undefined {
	if (args[0] === "inspect") {
		const formats = optionValues(args.slice(1), "--format", "-f");
		if (!formats.length || formats.some(f => !dockerFieldOnly(f))) {
			return rule("docker-inspect", "Use `docker inspect --format '{{.Config.Image}}'` for a non-secret field.");
		}
	}
	if (args[0] === "compose" && args.includes("config") && !["--services", "--images"].includes(args.at(-1) ?? "")) {
		return rule("docker-compose-config", "Use `docker compose config --services` or `--images` for a non-secret projection.");
	}
}

function countOnlyQuery(name: string, args: string[]): boolean {
	if (name !== "az" || args.slice(0, 3).join(" ") !== "keyvault secret list") return false;
	const query = optionValues(args, "--query");
	return query.length === 1 && query[0] === "length(@)";
}

function dumperRule(name: string, args: string[]): Rule | undefined {
	const part = [name, ...args].join(" ");
	if (countOnlyQuery(name, args)) return;
	return DUMPERS.find(([pattern]) => pattern.test(part))?.[1];
}

function directRule(name: string, args: string[], call: ShellCommand, projected: boolean): Rule | undefined {
	return environmentRule(name, args, call, projected)
		?? (name === "kubectl" ? kubectlRule(args) : undefined)
		?? (name === "docker" ? dockerRule(args) : undefined)
		?? credentialFileRule(name, args, call.redirects)
		?? dumperRule(name, args);
}

const CURL_SWITCH = /^(?:-[fsSL]+|--(?:silent|show-error|fail|fail-with-body|location|compressed|globoff|head))$/;
const HTTP_OPTION = /^(?:-[XmdoAub]|--(?:request|data(?:-raw|-binary|-urlencode)?|json|output|user-agent|user|cookie|connect-timeout|max-time|url))$/;
const WGET_SWITCH = /^(?:-q|--quiet)$/;

/** Allow only actual header operands, never when tracing or an unknown option is present. */
function headers(words: string[], program: number): Set<number> {
	const name = basename(words[program] ?? ""), result = new Set<number>();
	if (name !== "curl" && name !== "wget") return result;
	for (let i = program + 1; i < words.length; i++) {
		const arg = words[i];
		if (arg === "--") break;
		if (arg === "--header" || (name === "curl" && arg === "-H")) result.add(++i);
		else if (arg.startsWith("--header=") || (name === "curl" && /^-H./.test(arg))) result.add(i);
		else if (name === "curl" && HTTP_OPTION.test(arg)) i++;
		else if (arg.startsWith("-") && !(name === "curl" ? CURL_SWITCH : WGET_SWITCH).test(arg)) return new Set();
	}
	return result;
}

function captureVariable(call: ShellCommand, word: number): string | undefined {
	// Only a standalone whole-value assignment can start the capture workflow.
	if (!call.words.every((_, i) => call.assignments.has(i))) return;
	if (call.substitutions.filter(sub => sub.word === word).length !== 1) return;
	const name = /^([A-Za-z_]\w*)=(?:\$\(\)|``)$/.exec(call.words[word] ?? "")?.[1];
	// Shell-defined variables can execute code or influence child processes when assigned.
	return name && !/^(?:BASH.*|SHELLOPTS|ENV|PATH|IFS|PROMPT_COMMAND|PS[0-4]|GLOBIGNORE)$/.test(name) ? name : undefined;
}

function capturable(name: string, args: string[]): boolean {
	if (name === "printenv") return args.some(arg => ENV_NAME.test(arg) && isSecretKey(arg));
	return CAPTURABLE.test([name, ...args].join(" "));
}

function cleanCommand(call: ShellCommand): boolean {
	return !call.pipe && !call.documents.length && !call.redirects.length;
}

function literalAcquisition(commands: ShellCommand[]): Rule | undefined {
	if (commands.length !== 1) return;
	const call = commands[0], [program, ...args] = call.words;
	const name = basename(program ?? "");
	if (cleanCommand(call) && !call.dynamic.size && capturable(name, args)) return directRule(name, args, call, false);
}

function headerUsesOnly(call: ShellCommand, captures: Map<string, Rule>, headerWords: Set<number>): boolean {
	if (!headerWords.size || call.substitutions.length || !cleanCommand(call)) return false;
	const names = new RegExp(`\\b(?:${[...captures.keys()].join("|")})\\b`);
	let used = false;
	for (const [i, word] of call.words.entries()) {
		let literal = word;
		if (headerWords.has(i)) {
			const expansions = call.headerExpansions.filter(e => e.word === i && captures.has(e.text.replace(/[$\{\}]/g, "")));
			for (const { offset, text } of expansions.reverse()) literal = literal.slice(0, offset) + literal.slice(offset + text.length);
			used ||= expansions.length > 0;
		}
		// An unrecognized expansion could supply another argument or option after evaluation.
		if (names.test(literal) || (call.dynamic.has(i) && /[$`*?\[]/.test(literal))) return false;
	}
	return used;
}

function expandedRule(call: ShellCommand, depth: number, captures: Map<string, Rule>, allowedHeaders?: Set<number>): Rule | undefined {
	for (const doc of call.documents) {
		const matched = shellCommandRule(heredocExpansions(doc), depth + 1);
		if (matched) return matched;
	}
	for (const sub of call.substitutions) {
		const variable = allowedHeaders && captureVariable(call, sub.word);
		const isHeader = sub.doubleQuoted && allowedHeaders?.has(sub.word);
		const acquisition = variable || isHeader ? literalAcquisition(sub.commands) : undefined;
		if (acquisition) {
			if (variable) captures.set(variable, acquisition);
			continue;
		}
		const matched = shellCommandRule(sub.commands, depth + 1);
		if (matched) return matched;
	}
}

function shellCommandRule(commands: ShellCommand[], depth: number, localRoot = false): Rule | undefined {
	if (depth > 8) return;
	const files = new Map<string, string>(), captures = new Map<string, Rule>();
	for (const [index, call] of commands.entries()) {
		const program = shellProgram(call.words), [prog, ...args] = call.words.slice(program);
		const name = basename(prog ?? ""), headerWords = program === 0 ? headers(call.words, program) : new Set<number>();
		// A local standalone capture only starts a literal workflow. Once live, no
		// other command may inspect shell state, export the name, or run arbitrary code.
		if (captures.size && !headerUsesOnly(call, captures, headerWords)) return captures.values().next().value;
		const projected = (name === "env" || name === "printenv") && envCount(commands, index);
		const allowCapture = localRoot && index === 0 && cleanCommand(call);
		const matched = directRule(name, args, call, projected)
			?? expandedRule(call, depth, captures, allowCapture ? headerWords : undefined);
		if (matched) return matched;
		for (const source of shellSources(commands, index, files)) {
			const sourced = shellCommandRule(shellCommands(source), depth + 1);
			if (sourced) return sourced;
		}
	}
}

// The pre-narrowing rules remain the fallback for opaque execution. In addition to
// the original matches, fail closed on a bare env word regardless of the runner's options.
const LEGACY_DUMPERS: [RegExp, Rule][] = [
	[/\bhelm\s+get\s+(?:values|manifest|all)\b/, rule("helm-get", "Use `helm status RELEASE` or request a single non-secret field instead of values/manifests.")],
	[/\bdocker\s+compose\b[^;\n|&]*\bconfig\b/, rule("docker-compose-config", "Use `docker compose config --services` or `--images` for a non-secret projection.")],
	[/\bprintenv\b|^\s*[('"\s]*(?:env|set)[)'"\s]*$|\b(?:bash|sh)\s+-c\s+["']?env["']?(?:\s*$|\s*\))|\b(?:kubectl|docker)\s+exec\b[^;\n|&]*\senv(?:\s*$|\s*[)' "])|\bexport\s+-p\b/, rule("environment", "Name the non-secret variable you need instead of dumping the environment.")],
	[/\bgh\s+(?:secret\s+(?:list|get)\b|api\b[^;\n|&]*\/actions\/secrets\b|auth\s+token\b)/, rule("github-secrets", "Use `gh auth status` or request only non-secret repository metadata.")],
	[/\bvault\s+(?:read|kv\s+get|token\s+lookup)\b/, rule("vault", "Use `vault kv metadata get PATH` for metadata, not secret values.")],
	[/\bpulumi\b[^;\n|&]*--show-secrets\b/, rule("pulumi-secrets", "Omit `--show-secrets` so Pulumi keeps secret values encrypted.")],
	[/\baz\s+keyvault\s+secret\s+(?:show|list)\b/, rule("azure-keyvault", "Request only a non-secret field with `--query id -o tsv` instead of dumping secrets.")],
	[/\baws\s+secretsmanager\s+get-secret-value\b/, rule("aws-secretsmanager", "Use `aws secretsmanager describe-secret --secret-id ID` for metadata.")],
	[/\baws\s+ssm\s+get-parameters?\b[^;\n|&]*--with-decryption\b/, rule("aws-ssm", "Omit `--with-decryption` and request only parameter metadata.")],
	[/\bgcloud\s+secrets\s+versions\s+access\b/, rule("gcloud-secrets", "Use `gcloud secrets versions describe VERSION --secret=NAME` for metadata.")],
	[/\bop\s+(?:read|item\s+get)\b/, rule("onepassword", "Use `op item list --fields id,title` for metadata instead of item contents.")],
	[/\bsecurity\s+find-(?:generic|internet)-password\b[^;\n|&]*\s-w\b/, rule("keychain-password", "Omit `-w` and request only non-secret keychain metadata.")],
];

/** Only uppercase assignment patterns indicate a credential search, not code identifiers. */
function recursiveAssignmentPattern(command: string): boolean {
	const args = /\bgrep\b([\s\S]*)/.exec(command)?.[1].match(/"(?:\\.|[^"\\])*"|'[^']*'|\S+/g) ?? [];
	const pattern = args.find(arg => !arg.startsWith("-") || arg.startsWith("--regexp="));
	return /^(?:export\s+)?(?:[A-Z_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|PWD|API_?KEY|ACCESS_?KEY|PRIVATE_?KEY|CREDENTIALS?|CONNECTION_?STRING)[A-Z_]*)=/.test(
		(pattern ?? "").replace(/^--regexp=/, "").replace(/^["']|["']$/g, ""));
}

/** Deliberately do not treat a pipe to jq/grep as proof that a credential dump is safe. */
function legacyCommandRule(command: string): Rule | undefined {
	for (const part of command.split(/[;\n|&]/)) {
		if (/\bgit\b[^;\n|&]*\bgrep\b/.test(part)) continue;
		const kubectl = /\bkubectl\b([\s\S]*)/.exec(part)?.[1];
		if (kubectl) {
			if (/\bconfig\s+view\b[^;\n|&]*--raw\b/.test(kubectl)) return rule("kubectl-config-raw", "Omit `--raw` and request non-secret context names with `kubectl config get-contexts -o name`.");
			const operation = /\b(get|describe)\b([\s\S]*)/.exec(kubectl);
			if (operation && RESOURCE.test(operation[2])) {
				const secret = operation[1] === "get" && /(?:^|\s)secrets?(?=[\s/,]|$)/.test(operation[2]);
				const outputs = [...part.matchAll(/(?:^|\s)(?:-o(?:=|\s*)|--output(?:=|\s+))["']?([^\s"']+)/g)].map(m => m[1]);
				const full = outputs.some(output => /^(?:json|yaml)$/.test(output));
				const secretDump = secret && (outputs.some(output => output !== "name" && output !== "custom-columns=NAME:.metadata.name")
					|| /--template(?:=|\s)/.test(part));
				const envProjection = outputs.some(output => /^jsonpath/.test(output)) && /\.\.?env\b/.test(part);
				if (secretDump || envProjection || operation[1] === "describe" || (!secret && full)) return rule("kubectl-credentials",
					"Use `-o name` or `-o custom-columns=NAME:.metadata.name` for Secret metadata; for non-secret resources project only the field you need.");
			}
		}
		if (/^\s*(?:command\s+)?(?:\/usr\/bin\/)?env\s*(?:-0\s*)?(?:[<>]|$)|\bdeclare\s+-[A-Za-z]*[xp]\s*(?:[<>]|$)/.test(part)) {
			return rule("environment", "Name the non-secret variable you need instead of dumping the environment.");
		}
		if (/(?:\b(?:cat|less|head|tail|bat|more|grep)\s|<)[^;\n|&]*\/proc\/(?:self|\d+|\*)\/environ\b/.test(part)) {
			return rule("environment", "Name the non-secret variable you need instead of dumping the environment.");
		}
		if (/\bgrep\b.*(?:\s-[A-Za-z]*[rR][A-Za-z]*\b|\s--recursive\b)/.test(part)
			&& recursiveAssignmentPattern(part)) {
			return rule("credential-search", "Search for a specific non-secret key instead of recursively printing credential assignments.");
		}
		if (/\bdocker\s+inspect\b/.test(part) && !/--format(?:=|\s)/.test(part)) return rule("docker-inspect", "Use `docker inspect --format '{{.Config.Image}}'` for a non-secret field.");
		if ((/\b(?:cat|less|head|tail|bat|more)\s/.test(part) || /\bgrep\b.*(?:\s-[A-Za-z]*[rR][A-Za-z]*\b|\s--recursive\b)/.test(part) || /\bbase64\b[^;\n|&]*(?:\s-(?:d|D|--decode)\b|--decode\b)[^;\n|&]*</.test(part)) && FILE.test(part)) {
			return rule("credential-file", "Request a non-secret field or file metadata (`ls -l PATH`); do not print credential files.");
		}
		// These projections contain no variable values. Other compose config forms still dump credentials.
		if (/\bdocker\s+compose\b.*\bconfig\s+--(?:services|images)\s*$/.test(part)) continue;
		for (const [pattern, matched] of LEGACY_DUMPERS) if (pattern.test(part)) return matched;
	}
	return undefined;
}

const OPAQUE_ENV = /(?:^|[\s'"`(;|&=/])env(?=$|[\s'"`);|&<>])/;

export function commandRule(command: string): Rule | undefined {
	const commands = shellCommands(command);
	if (!hasOpaqueRunner(commands)) return shellCommandRule(commands, 0, true);
	const text = command.replace(/\\\n/g, "");
	return legacyCommandRule(command) ?? legacyCommandRule(text) ?? (OPAQUE_ENV.test(text) ? ENVIRONMENT : shellCommandRule(commands, 0));
}

export function blockReason(matched: Rule): string {
	return `secret-mask: ${matched.name} prints credentials. ${matched.alternative}`;
}

interface Candidate { start: number; end: number; kind: string; via?: "field" }
export interface Scan { text: string; kinds: string[]; count: number; skipped: boolean; findings?: Finding[] }
const TOKEN_PATTERNS: [string, RegExp][] = [
	["anthropic-key", /\bsk-ant-[A-Za-z0-9_-]{20,}/g],
	["openai-key", /\bsk-(?!ant-)(?:proj-|live-|test-)?[A-Za-z0-9_-]{24,}/g],
	["github-token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g],
	["aws-key", /\bAKIA[0-9A-Z]{16}\b/g],
	["google-key", /\bAIza[0-9A-Za-z_-]{35}/g],
	["slack", /\bxox[abprs]-[A-Za-z0-9-]{10,}|https:\/\/hooks\.slack\.com\/services\/[^\s"'<>]+/g],
	["jwt", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g],
	["stripe", /\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}/g],
	["mollie", /(?<![^\s"'=:])(?:live|test)_[A-Za-z0-9]{30,}/g],
	["sendgrid", /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g],
];

const SECTION_LIMIT = 65536;

function keySegments(name: string): string {
	return name.replace(/([A-Z])([A-Z][a-z])/g, "$1_$2")
		.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[^A-Za-z0-9]+/g, "_").toLowerCase();
}

/** Split camelCase/acronyms before matching whole underscore/word segments, never BYPASS. */
export function isSecretKey(name: string): boolean {
	const segments = keySegments(name);
	if (/(?:_(?:count|limit|type|name|ttl|length)|hash|policy)$/.test(segments)) return false;
	return /password|passwd/i.test(name) || /(?:^|_)(?:password|passwd|passphrase|pass|pwd|secret|token|api_?key|access_?key|secret_?key|client_?secret|private_?key|credentials?|connection_?string|account_?key|shared_?access_?key|shared_?access_?signature|sas|sig)(?:_|$)/.test(segments);
}

function nonCredentialValue(value: string): boolean {
	// Digits are not exempt: numeric PINs and passwords exist; counts/limits are exempted by key name instead.
	return /^(?:none|null|true|false|fail|pass|bearer)$/i.test(value);
}

function secretValue(value: string, quoted: boolean, terminated: boolean, relaxed = false): boolean {
	if (nonCredentialValue(value) || /^\*+$|^<[^>]*>$|^\$\{[^}]*\}$|^\$[A-Za-z_][A-Za-z0-9_]*$|^\[REDACTED:[^\]]+\]$/.test(value)
		|| /^(?:REDACTED|changeme|example|null|true|false|string|number|boolean|undefined|any|unknown|never|void|object|symbol|bigint|Array|Record|Promise|Readonly|Date)(?:<.*>)?$/i.test(value)
		|| /^(?:[\w$.]+\[|[A-Za-z_$][\w$]*<|\(|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*(?:\.|\())/.test(value)
		|| (!quoted && /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*(\(.*\))?[;,]?$/.test(value)
			&& (terminated || /[.();,]/.test(value) || (!relaxed && !/[0-9]/.test(value))))) return false;
	if (relaxed) return true;
	if (!quoted && /^[A-Za-z0-9]+$/.test(value) && /[A-Za-z]/.test(value)) {
		const digits = value.match(/[0-9]/g)?.length ?? 0;
		const letters = value.length - digits;
		return (digits >= 2 && letters >= 2) || (value.length >= 12 && digits >= 1);
	}
	return /[0-9+/=~!@#$%^&*-]/.test(value) || (value.length >= 20 && /[a-z]/.test(value) && /[A-Z]/.test(value));
}

function privateKeys(text: string, out: Candidate[]): void {
	const begins = /-----BEGIN [A-Z ]{0,80}PRIVATE KEY-----/g;
	for (let match = begins.exec(text); match; match = begins.exec(text)) {
		const start = match.index + match[0].length;
		// Bounded search, never an unbounded lazy body for each nested BEGIN. An incomplete
		// or over-limit PEM is hidden through EOF rather than leaking a truncated fragment.
		const closing = /-----END [A-Z ]{0,80}PRIVATE KEY-----/.exec(text.slice(start, start + SECTION_LIMIT + 110));
		const end = closing && closing.index <= SECTION_LIMIT ? start + closing.index : text.length;
		if (end > start) out.push({ start, end, kind: "private-key" });
		begins.lastIndex = closing && closing.index <= SECTION_LIMIT ? end + closing[0].length : text.length;
	}
}

function envJson(text: string, out: Candidate[]): void {
	const pairs = /"(name|value)"\s*:\s*"((?:\\.|[^"\\])*)"\s*,\s*"(name|value)"\s*:\s*"((?:\\.|[^"\\])*)"/gd;
	for (const match of text.matchAll(pairs)) {
		if (match[1] === match[3]) continue;
		const name = match[1] === "name" ? match[2] : match[4];
		let decoded: string;
		try { decoded = JSON.parse(`"${name}"`); } catch { decoded = name; }
		if (!isSecretKey(decoded)) continue;
		const [start, end] = match.indices![match[1] === "value" ? 2 : 4]!;
		if (end > start && !nonCredentialValue(text.slice(start, end))) out.push({ start, end, kind: "env-value" });
	}
}

interface EnvField { key: string; value: string; start: number; end: number; indent: number }
function envYaml(line: string, offset: number, previous: EnvField | undefined, out: Candidate[]): EnvField | undefined {
	const match = /^([ \t]*)(-[ \t]+)?(name|value):[ \t]*(?:"((?:\\.|[^"\\])*)"|'((?:''|[^'])*)'|([^#\r\n]*?))[ \t]*(?:#.*)?(?:\r?\n)?$/d.exec(line);
	if (!match) return undefined;
	const group = match[4] !== undefined ? 4 : match[5] !== undefined ? 5 : 6;
	const [start, end] = match.indices![group]!;
	const field: EnvField = { key: match[3], value: match[group], start: offset + start, end: offset + end, indent: match[1].length + (match[2]?.length ?? 0) };
	if (previous && !match[2] && previous.indent === field.indent && previous.key !== field.key) {
		const name = field.key === "name" ? field : previous;
		const value = field.key === "value" ? field : previous;
		if (isSecretKey(name.value) && value.end > value.start && !nonCredentialValue(value.value)) out.push({ start: value.start, end: value.end, kind: "env-value" });
	}
	return field;
}

/**
 * Relax short/letters-only detection only for env-style assignments of an UPPERCASE secret-named key:
 * `KEY=value` (line start, after whitespace/`export `, or inside a quoted/listed entry such as docker's
 * `["DB_PASSWORD=x"]` or `-e KEY=x`, also as a command prefix) and YAML map entries `KEY: value` alone on a line
 * (compose `environment:`). Code (spaces around `=`, lowercase identifiers, trailing `,`/`;`/brackets) keeps the
 * stricter thresholds of `connections`.
 */
const ENV_FORMS = [
	/(?:^|[ \t"'\[,(])(?:export[ \t]+)?([A-Z_][A-Z0-9_]*)=(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s"'`;,&|()[\]{}<>\\]+))(?=$|[\s"',\])])/gmd,
	/^[ \t]*(?:-[ \t]+)?([A-Z_][A-Z0-9_]*):[ \t]+(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s#"'`;,&|()[\]{}<>\\]+))[ \t]*(?:#.*)?\r?$/gmd,
];
function envAssignments(text: string, out: Candidate[]): void {
	for (const form of ENV_FORMS) {
		for (const match of text.matchAll(form)) {
			if (!isSecretKey(match[1])) continue;
			const group = match[2] !== undefined ? 2 : match[3] !== undefined ? 3 : 4;
			const value = match[group];
			if (value.length < 4 || !secretValue(value, group !== 4, false, true)) continue;
			connectionCandidate(text, match[1], match.indices![group]!, out);
		}
	}
	// A whole quoted entry (docker `Env` JSON, list items): the value runs to the closing quote, spaces included.
	const entries = /(["'])(?:export[ \t]+)?([A-Z_][A-Z0-9_]*)=((?:(?!\1)[^\r\n\\]|\\.)+)\1/gd;
	for (const match of text.matchAll(entries)) {
		if (!isSecretKey(match[2])) continue;
		const value = match[3];
		if (value.length < 4 || !secretValue(value, true, false, true)) continue;
		connectionCandidate(text, match[2], match.indices![3]!, out);
	}
}

function loopbackHost(authority: string): boolean {
	if (authority === "::1") return true;
	const host = /^(\[[^\]]+\]|[^:]+)(?::\d{1,5})?$/.exec(authority)?.[1].toLowerCase();
	return host === "localhost" || host === "[::1]" || (!!host && isIP(host) === 4 && host.startsWith("127."));
}

const LOOPBACK_NAME = /^[A-Za-z][A-Za-z0-9_.-]{0,31}$/;
const LOOPBACK_BOOLEAN = /^(?:true|false)$/;
const LOOPBACK_OPTIONS = new Map<string, RegExp>([
	["replicaSet", LOOPBACK_NAME], ["authSource", LOOPBACK_NAME], ["appName", LOOPBACK_NAME],
	["directConnection", LOOPBACK_BOOLEAN], ["tls", LOOPBACK_BOOLEAN], ["ssl", LOOPBACK_BOOLEAN],
	["retryWrites", LOOPBACK_BOOLEAN], ["w", /^(?:majority|[0-9]{1,2})$/],
	["sslmode", /^(?:disable|allow|prefer|require|verify-ca|verify-full)$/],
	["connectTimeoutMS", /^[0-9]{1,8}$/], ["serverSelectionTimeoutMS", /^[0-9]{1,8}$/],
]);

function benignLoopbackOption(pair: string): boolean {
	const option = /^([A-Za-z][A-Za-z0-9]*)=([A-Za-z0-9_.-]{1,64})$/.exec(pair);
	if (!option) return false;
	const [, key, value] = option;
	if (!LOOPBACK_OPTIONS.get(key)?.test(value)) return false;
	// Numbers are expected for these typed options, not arbitrary names or secrets.
	return /^(?:connectTimeoutMS|serverSelectionTimeoutMS|w)$/.test(key)
		|| !secretValue(value.replace(/[_.-]/g, ""), false, false);
}

function loopbackConnection(text: string, start: number, end: number): boolean {
	// Bare field captures stop at separators (or IPv6 brackets in env forms). Inspect
	// the rest of that token too, never exempting a local prefix of a remote/secret URL.
	const suffix = /^[,;&\[\]][^\s"'`|(){}<>\\]*/.exec(text.slice(end))?.[0] ?? "";
	// Only known development database paths; no fragments, matrix params, escapes or second query.
	const uri = /^[a-z][a-z0-9+.-]{0,31}:\/\/([^/?#;\s\\]+)(?:\/(?:db|test|cratis-dev)?)?(?:\?([^?#;\s\\]+))?$/i.exec(text.slice(start, end) + suffix);
	if (!uri || !uri[1].split(",").every(loopbackHost)) return false;
	return !uri[2] || uri[2].split("&").every(benignLoopbackOption);
}

function connectionField(name: string): boolean {
	const normalized = name.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
	if (/pass|pwd|secret|token|key|credential|sig|auth|sas/.test(normalized)) return false;
	return /connection|(?:url|uri)$|^mongo/.test(normalized);
}

function publicEndpoint(field: string, value: string): boolean {
	return /(?:^|_)(?:endpoint|url|uri)$/.test(keySegments(field))
		&& /^https:\/\/[a-z0-9.-]+(?::\d{1,5})?(?:\/[a-z][a-z_.-]{0,31}){1,6}\/?$/.test(value);
}

// grep -n / rg --column output: <file>:<line>:[<column>:] followed by only a keyword or an empty letters-only call.
const GREP_SOURCE_LINE = /^\d+:(?:\d{1,4}:)?(?:(?:import|export|from|const|let|var|function|return|class|interface|type|enum|public|private|protected|internal|static|readonly|async|await|if|else|for|foreach|while|switch|case|try|catch|finally|throw|new|using|namespace|record|def|package|module|require|describe|test|it|expect|assert|void|string|int|bool)|[A-Za-z]+\(\))$/;

function grepSourceLine(field: string, value: string): boolean {
	return /\.(?:ts|tsx|js|mjs|cjs|cs|py|go|rs|java|kt|rb|sh)$/.test(field) && GREP_SOURCE_LINE.test(value);
}

function sourceLineReference(field: string, value: string): boolean {
	return /\.(?:ts|tsx|js|mjs|cjs|cs|py|go|rs|java|kt|rb|sh|md|json|yaml|yml|toml)$/.test(field)
		&& /^\d+(?::\d+)?(?:[-–]\d+)?[`'")\],.;:]*$/.test(value);
}

function proseField(text: string, index: number, field: string, value: string): boolean {
	if (field === "pass" && /^[a-z]+(?:\+[a-z]+)+$/.test(value)) {
		// Other words before "pass" can describe the credential, not a review phase.
		const teaching = /(?<=\bteaching[ \t]+)/iy;
		teaching.lastIndex = index;
		return teaching.test(text);
	}
	if (!/^(?:PASS|FAIL|PASSED)$/.test(field) || !/^(?:[A-Z]?[a-z]+|[A-Z]+)(?:\/(?:[A-Z]?[a-z]+|[A-Z]+))+[.)`]?$/.test(value)) return false;
	// Only a known verdict context ("review PASS:", "Tier 1 PASS:") counts; other words can describe a credential.
	const verdict = /(?<=\b(?:review|verdict|gate|checks?|tests?|build|lint|status|result|tier[ \t]+[0-9]+)[ \t]+)/iy;
	verdict.lastIndex = index;
	return verdict.test(text);
}

function connectionCandidate(text: string, field: string, [start, end]: [number, number], out: Candidate[]): void {
	const value = text.slice(start, end);
	if (sourceLineReference(field, value)) return;
	// Bare captures may stop before a credential-bearing suffix. Never exempt only its public prefix.
	if (!/[,;&\[\]{}()<>\\|`]/.test(text[end] ?? "") && publicEndpoint(field, value)) return;
	const connection = connectionField(field);
	if (connection && loopbackConnection(text, start, end)) return;
	out.push({ start, end, kind: "connection-string", ...(!connection ? { via: "field" as const } : {}) });
}

function adoPassword(text: string, index: number, field: string, separator: string): boolean {
	// In an ADO string the semicolon separates fields, not code statements.
	if (separator !== "=" || !/^(?:password|pwd)$/i.test(field)) return false;
	const afterConnectionField = /(?<=(?:^|[;"'\s])(?:Server|Data Source|Database|Initial Catalog|User ID|UID)[ \t]*=[^;\r\n]+;[ \t]*)/iy;
	afterConnectionField.lastIndex = index;
	return afterConnectionField.test(text);
}

function sourceFieldValue(text: string, index: number, field: string, value: string): boolean {
	// A named argument can repeat the parameter name. Other values remain credential candidates.
	const closedCall = /^(?:[A-Za-z_]+\.)*([A-Za-z_]+)\)+(?:\.[A-Za-z_]+\([A-Za-z_]*\)\)*)*$/.exec(value);
	if (closedCall?.[1].toLowerCase() === field.toLowerCase()) {
		const argument = /(?<=[(,]\s*)/y;
		argument.lastIndex = index;
		return argument.test(text);
	}
	if (!/^[A-Za-z_]+(?:\.[A-Za-z_]+)*\{$/.test(value)) return false;
	const declaration = /(?<=\b(?:class|interface)[ \t]+)/y;
	declaration.lastIndex = index;
	return declaration.test(text);
}

// Also start after a leading `--` flag or a `-` at a diff/content boundary.
const CONNECTION_FIELDS = /(?:(?<![\w$.-])|(?<=(?<![\w$.-])--)|(?<=(?:^|\s)-))(["']?)([A-Za-z_$][\w$.-]{0,255})\1[ \t]*([=:])[ \t]*(?:(["'])((?:\\.|(?!\4)[^\\\r\n])*)\4|([^\s"';,&]{8,}))/gd;
const REDACTION_MARKER = /\[REDACTED:[A-Za-z0-9-]{1,64}\]/g;

function connections(text: string, out: Candidate[], outbound: boolean): void {
	for (const match of text.matchAll(new RegExp(CONNECTION_FIELDS))) judgeField(text, match, out, outbound);
}

function declarationAt(text: string, index: number): boolean {
	const declaration = /(?<=\b(?:const|let|var)[ \t]+)/y;
	declaration.lastIndex = index;
	return declaration.test(text);
}

function judgeField(text: string, match: RegExpMatchArray, out: Candidate[], outbound: boolean): void {
	const [, keyQuote, field, separator, valueQuote] = match;
	if (!isSecretKey(field)) return;
	const group = valueQuote ? 5 : 6;
	const captured = match[group];
	// A marker is not part of the preceding credential. Preserve it inbound but redact it outbound.
	const marker = captured.search(REDACTION_MARKER);
	const prefix = marker > 0 ? captured.slice(0, marker) : "";
	const value = outbound ? captured : prefix || captured;
	const start = match.indices![group]![0], end = start + value.length;
	const index = match.index!;
	// The bare-value capture excludes delimiters; retain that code-expression signal.
	const terminated = text[end] === "," || (text[end] === ";" && !adoPassword(text, index, field, separator));
	// A JS declaration's regex literal may contain quotes that truncate the capture.
	const regexLiteral = !valueQuote && value.startsWith("/")
		&& declarationAt(text, index);
	if (value.length < 8 || regexLiteral) return;
	const secretPrefix = outbound && prefix.length >= 8 && secretValue(prefix, !!valueQuote, false);
	if (!secretPrefix && !secretValue(value, !!valueQuote, terminated)) return;
	// Do not infer prose or code from a bare prefix cut off by a quote or '&'.
	const bareColon = separator === ":" && !keyQuote && !valueQuote && /^[\s,;]?$/.test(text[end] ?? "");
	// Only a bare, unquoted, fully captured value can be a grep source line.
	// grep prints `path:line:` with no whitespace; config files (yaml, json, …) never qualify.
	const adjacent = match.indices![3]![1] === start;
	if (bareColon && adjacent && grepSourceLine(field, value)) return;
	if (bareColon && (proseField(text, index, field, value) || sourceFieldValue(text, index, field, value))) return;
	connectionCandidate(text, field, [start, end], out);
}

function values(text: string, pattern: RegExp, kind: string, out: Candidate[], offset = 0, group = 2): void {
	for (const match of text.matchAll(pattern)) {
		const value = match[group];
		if (!value || value.includes("[REDACTED:")) continue;
		const start = match.index + match[0].indexOf(value, group === 2 ? match[1].length : 0);
		out.push({ start: offset + start, end: offset + start + value.length, kind });
	}
}

interface Container { start: number; end: number; open: string }
/** Indexed JSON ranges avoid a linear .find for every Secret/users/data key. */
function containers(text: string) {
	const stack: Container[] = [];
	const byStart = new Map<number, Container>(), owners = new Map<number, Container>();
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c === "\\") i++;
			else if (c === '"') quoted = false;
		} else if (c === '"') {
			const owner = stack.at(-1);
			if (owner?.open === "{" && text.startsWith('"kind"', i)) owners.set(i, owner);
			quoted = true;
		} else if (c === "{" || c === "[") {
			const block: Container = { start: i, end: text.length, open: c };
			stack.push(block); byStart.set(i, block);
		} else if (c === "}" || c === "]") {
			const top = stack.pop();
			if (top) top.end = i + 1;
		}
	}
	return { byStart, owner: (index: number) => owners.get(index) };
}

function kubeCandidates(text: string, out: Candidate[]): void {
	if (!/"(?:users|kind)"|(?:^|\n)[ \t-]*(?:users|kind|data|name|value):/.test(text)) return;
	const blocks = containers(text);
	const userKey = /("(?:client-key-data|client-certificate-data|token|password)"\s*:\s*")([^"\r\n]+)"/g;
	for (const match of text.matchAll(/"users"\s*:\s*\[/g)) {
		const start = match.index + match[0].length - 1;
		const block = blocks.byStart.get(start);
		if (block && block.end - start > SECTION_LIMIT) out.push({ start: start + 1, end: block.end - 1, kind: "kube-data" });
		else if (block) values(text.slice(start, block.end), userKey, "kube-data", out, start);
	}
	for (const match of text.matchAll(/"kind"\s*:\s*"Secret"/g)) {
		const block = blocks.owner(match.index);
		if (!block) continue;
		if (block.end - block.start > SECTION_LIMIT) {
			out.push({ start: block.start + 1, end: block.end - 1, kind: "kube-data" });
			continue;
		}
		const secret = text.slice(block.start, block.end);
		for (const data of secret.matchAll(/"data"\s*:\s*\{/g)) {
			const start = block.start + data.index + data[0].length - 1;
			const body = blocks.byStart.get(start);
			if (body) values(text.slice(start, body.end), /("[^"\r\n]{1,256}"\s*:\s*")([A-Za-z0-9+/=]{40,65536})"/g, "kube-data", out, start);
		}
	}
	let offset = 0;
	// kubectl commonly emits data BEFORE kind. Detect kind over the whole YAML document.
	// Captured separators retain exact source offsets without reserializing any content.
	for (const document of text.split(/(^---[ \t]*\r?$)/m)) {
		const secretDocument = /^[ \t]*kind:[ \t]*Secret[ \t]*\r?$/m.test(document);
		let usersIndent = -1, dataIndent = -1, dataStart = 0;
		let previousEnv: EnvField | undefined;
		function finishData(end: number) {
			if (dataIndent >= 0 && end - dataStart > SECTION_LIMIT) out.push({ start: dataStart, end, kind: "kube-data" });
		}
		for (const line of document.split(/(?<=\n)/)) {
			previousEnv = envYaml(line, offset, previousEnv, out);
			const indent = /^ */.exec(line)![0].length;
			const meaningful = line.trim() !== "" && !/^\s*#/.test(line);
			if (usersIndent >= 0 && meaningful && indent <= usersIndent && !/^\s*-/.test(line)) usersIndent = -1;
			if (/^\s*users:\s*$/.test(line.trimEnd())) usersIndent = indent;
			if (usersIndent >= 0) values(line, /(\b(?:client-key-data|client-certificate-data|token|password):\s*["']?)([^\s"'#]+)(?:["']|\s|$)/g, "kube-data", out, offset);
			if (dataIndent >= 0 && meaningful && indent <= dataIndent) { finishData(offset); dataIndent = -1; }
			if (secretDocument && /^\s*data:\s*$/.test(line.trimEnd())) { dataIndent = indent; dataStart = offset + line.length; }
			if (dataIndent >= 0 && indent > dataIndent && offset - dataStart < SECTION_LIMIT) {
				if (line.length <= SECTION_LIMIT) values(line, /(^[ \t]*[^\s:]{1,256}:[ \t]*["']?)([A-Za-z0-9+/=]{40,65536})(?:["']|\s|$)/g, "kube-data", out, offset);
			}
			offset += line.length;
		}
		finishData(offset);
	}
}

export interface ScanOptions { diagnostics?: boolean; mode?: "outbound" }

function outboundMarkers(text: string, mode: ScanOptions["mode"]): Candidate[] {
	if (mode !== "outbound") return [];
	return [...text.matchAll(/\[REDACTED:/g)].map(match => ({
		start: match.index, end: match.index + match[0].length, kind: "untrusted-redaction-marker",
	}));
}

function collect(text: string, out: Candidate[], outbound: boolean): void {
	privateKeys(text, out);
	for (const [kind, pattern] of TOKEN_PATTERNS) {
		for (const match of text.matchAll(pattern)) {
			if (kind === "openai-key") {
				const body = match[0].replace(/^sk-(?:proj-|live-|test-)?/, "");
				if (body.length < 24 || (body.match(/[0-9]/g)?.length ?? 0) < 2) continue;
			}
			out.push({ start: match.index, end: match.index + match[0].length, kind });
		}
	}
	values(text, /(\baws_secret_access_key\s*=\s*)(\S+)/gi, "aws-key", out);
	envJson(text, out);
	kubeCandidates(text, out);
	values(text, /(\b[a-z][a-z0-9+.-]{0,31}:\/\/[^\s/:@]+:)([^\s@/"]{3,})@/gi, "url-credentials", out);
	connections(text, out, outbound);
	envAssignments(text, out);
}

// Keep the short location and first-colon readings for ordinary grep records. For refs, colon paths,
// or log prefixes, also try a later colon before an assignment (including -H without numbering),
// or the last numbered separator. The lookahead only selects a boundary; collect still judges the field.
const GREP_PREFIXES = [
	/(?:(?:[A-Za-z]:[\\/])?[^:\0\r\n]+?[:-])?\d+[:-](?:\d+[:-])?/y,
	/(?:[A-Za-z]:[\\/])?[^:\0\r\n]+:(?:\d+[:-](?:\d+[:-])?)?/y,
	/[^:\0\r\n]+:[^\0\r\n]*?:(?=[ \t]*(?:(?:-|export)[ \t]+)?["']?[A-Za-z_$][\w$.-]{0,255}["']?[ \t]*(?:=|:[ \t]))|[^\0\r\n]+[:-]\d+[:-]/y,
];
const GREP_COLOUR = /\x1b\[[\d:;]*[mK]/g;

// Each entry maps the start of a contiguous run in the view to its start in the source.
interface ContentView { text: string; starts: number[]; sources: number[] }

function grepColourView(text: string): ContentView | undefined {
	const parts: string[] = [], starts = [0], sources = [0];
	let source = 0, length = 0;
	for (const escape of text.matchAll(GREP_COLOUR)) {
		parts.push(text.slice(source, escape.index));
		length += escape.index - source;
		source = escape.index + escape[0].length;
		starts.push(length);
		sources.push(source);
	}
	if (!source) return undefined;
	parts.push(text.slice(source));
	return { text: parts.join(""), starts, sources };
}

// Removing prefixes restores content indentation. NUL record separators (-z/-Z) become newlines.
export function grepContentViews(text: string): ContentView[] {
	const views: ContentView[] = [];
	for (const prefix of GREP_PREFIXES) {
		const parts: string[] = [], starts: number[] = [], sources: number[] = [];
		const boundary = /[\n\0]/g;
		let changed = false, length = 0;
		for (let record = 0; record <= text.length;) {
			prefix.lastIndex = record;
			const location = prefix.exec(text);
			const content = location ? record + location[0].length : record;
			if (location) changed = true;
			boundary.lastIndex = content;
			const next = boundary.exec(text);
			const end = next ? next.index : text.length;
			starts.push(length);
			sources.push(content);
			parts.push(text.slice(content, end));
			length += end - content;
			if (!next) break;
			parts.push("\n");
			length++;
			if (next[0] === "\0") changed = true;
			record = end + 1;
		}
		if (changed && !views.some(view => view.sources.every((source, i) => source === sources[i]))) {
			views.push({ text: parts.join(""), starts, sources });
		}
	}
	return views;
}

function mapViewCandidates(view: ContentView, found: readonly Candidate[], out: Candidate[]): void {
	// Map an end from its last character, leaving any removed prefix or escape after it intact.
	const source = (position: number): number => {
		let low = 0, high = view.starts.length - 1;
		while (low < high) {
			const middle = (low + high + 1) >> 1;
			if (view.starts[middle] <= position) low = middle; else high = middle - 1;
		}
		return view.sources[low] + position - view.starts[low];
	};
	for (const candidate of found) {
		if (candidate.end <= candidate.start) continue;
		out.push({ ...candidate, start: source(candidate.start), end: source(candidate.end - 1) + 1 });
	}
}

function collectSearchViews(text: string, out: Candidate[], outbound: boolean): void {
	const colour = grepColourView(text);
	const visible = colour?.text ?? text;
	const candidates: Candidate[] = colour ? [] : out;
	collect(visible, candidates, outbound);
	// Search records can hide fields behind a prefix. Scan the record contents and map through
	// both views before applying spans to the original, formatted text.
	for (const view of grepContentViews(visible)) {
		const found: Candidate[] = [];
		collect(view.text, found, outbound);
		mapViewCandidates(view, found, candidates);
	}
	if (colour) mapViewCandidates(colour, candidates, out);
}

function allowlisted(text: string, { start, end }: Candidate, patterns: readonly RegExp[]): boolean {
	if (!patterns.length) return false;
	const value = text.slice(start, end).replace(GREP_COLOUR, "");
	return patterns.some(pattern => pattern.test(value));
}

export function scan(text: string, allowlist: readonly string[] = [], options: ScanOptions = {}): Scan {
	const result: Scan = { text, kinds: [], count: 0, skipped: false };
	if (options.diagnostics) result.findings = [];
	// Context-sensitive sections can exceed any fixed chunk overlap; withhold the whole part.
	if (Buffer.byteLength(text, "utf8") > MAX_BYTES) return {
		...result, text: WITHHELD_NOTICE, kinds: [WITHHELD_KIND], skipped: true,
	};
	const out = outboundMarkers(text, options.mode);
	const protectedSpans = options.mode === "outbound" ? []
		: [...text.matchAll(REDACTION_MARKER)].map(m => ({ start: m.index, end: m.index + m[0].length }));
	collectSearchViews(text, out, options.mode === "outbound");
	const allowed: RegExp[] = [];
	for (const pattern of options.mode === "outbound" ? [] : allowlist) { try { allowed.push(new RegExp(pattern)); } catch { /* invalid exemptions do not allow anything */ } }
	// Prefer the whole containing value, then the more specific earlier recognizer on ties.
	out.sort((a, b) => a.start - b.start || b.end - a.end);
	// Each candidate is judged on its own. A candidate inside an exempt value stays exempt; any other
	// candidate is redacted, and overlapping redactions merge into one span through the farthest end.
	const spans: { start: number; end: number; kind: string; via?: "field"; coarse: boolean }[] = [];
	let protectedIndex = 0, allowedUntil = 0;
	for (const candidate of out) {
		while (protectedIndex < protectedSpans.length && protectedSpans[protectedIndex].end <= candidate.start) protectedIndex++;
		const protectedSpan = protectedSpans[protectedIndex];
		const coarse = candidate.kind === "kube-data" && candidate.end - candidate.start > SECTION_LIMIT;
		if (!coarse && protectedSpan && candidate.end > protectedSpan.start) continue;
		if (candidate.end <= allowedUntil) continue;
		// A candidate inside an accepted span cannot change it or exempt anything outside it.
		const covering = spans.at(-1);
		if (covering && candidate.start < covering.end && candidate.end <= covering.end) {
			covering.coarse ||= coarse;
			continue;
		}
		if (allowlisted(text, candidate, allowed)) {
			allowedUntil = Math.max(allowedUntil, candidate.end);
			continue;
		}
		const last = spans.at(-1);
		if (last && candidate.start < last.end) {
			last.end = Math.max(last.end, candidate.end);
			last.coarse ||= coarse;
		} else spans.push({ ...candidate, coarse });
	}
	let renderedUntil = 0, lineCursor = 0, line = 1;
	const chunks: string[] = [];
	for (const span of spans) {
		if (result.findings && result.findings.length < MAX_FINDINGS) {
			for (; lineCursor < span.start; lineCursor++) if (text[lineCursor] === "\n") line++;
			result.findings.push({ kind: span.kind, line, ...(span.via ? { via: span.via } : {}) });
		}
		const marker = `[REDACTED:${span.kind}]`;
		// Existing markers inside a large section must not exempt its OTHER raw values.
		const replacement = span.coarse && options.mode !== "outbound" ? text.slice(span.start, span.end).split(/(\[REDACTED:[A-Za-z0-9-]{1,64}\])/g)
			.map((part, index) => index % 2 ? part : part ? marker : "").join("") : marker;
		chunks.push(text.slice(renderedUntil, span.start), replacement);
		renderedUntil = span.end;
		result.count++;
		if (!result.kinds.includes(span.kind)) result.kinds.push(span.kind);
	}
	if (result.count) result.text = chunks.join("") + text.slice(renderedUntil);
	return result;
}

// Paths never inherit configured value allowlists. Skipped checks fail closed.
export function pathSensitive(text: string): boolean {
	const result = scan(text);
	return result.skipped || result.count > 0;
}

export function summary(count: number, kinds: readonly string[]): string {
	return `[secret-mask] ${count} value(s) redacted (${kinds.join(", ")}). Rotate them; do not try to recover them.`;
}

export function logRedaction(session: string, tool: string, kinds: string[], count: number,
	file = join(homedir(), ".pi", "agent", "logs", "secret-mask.jsonl")): void {
	try {
		mkdirSync(dirname(file), { recursive: true });
		appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), session, tool, kinds, count }) + "\n", { mode: 0o600 });
	} catch { logError("secret-mask", "log", "Unable to append redaction metadata"); }
}

interface Dependencies {
	config: () => Config;
	guardOff: () => boolean;
	orchestrated: (cwd: string) => boolean;
	cratisRunner: CratisRunner;
	tools?: ToolLister;
	cratisSecrets: (cwd: string, command: string) => boolean | ReturnType<typeof cratisVerdict>;
	select: typeof guardSelect;
	decision: typeof orchLog;
	record: typeof logRedaction;
	error: (event: string) => void;
	role: (session: string) => Role;
}
export function createHandlers(overrides: Partial<Dependencies> = {}) {
	const roles = processRoles();
	const deps: Dependencies = {
		config: loadConfig,
		guardOff: () => isGuardOff("secrets"),
		orchestrated: cwd => isOrchestrated(process.env, cwd),
		cratisRunner: spawnRunner,
		cratisSecrets: (cwd, command) => cratisVerdict("secrets", cwd, command, { run: overrides.cratisRunner ?? spawnRunner, tools: overrides.tools }),
		select: guardSelect, decision: orchLog, record: logRedaction,
		error: event => logError("secret-mask", event, "Secret masking could not complete; no credential values logged"),
		role: session => roles.role(session), ...overrides,
	};
	let loggedOversize = false;
	function active(ctx: ExtensionContext): Config | undefined {
		const config = deps.config();
		return config.enabled && scopeAllows(config.scope, deps.role(ctx.sessionManager.getSessionId())) ? config : undefined;
	}
	function inspect(text: string, config: Config, diagnostics = false): Scan {
		const result = scan(text, config.allowlist, { diagnostics });
		if (result.skipped && !loggedOversize) { loggedOversize = true; deps.error("part-over-2MiB-skipped"); }
		return result;
	}
	function report(ctx: ExtensionContext, tool: string, kinds: string[], count: number, notice: string): void {
		// A failing notification/audit sink must never discard the redacted patch.
		try { deps.record(ctx.sessionManager.getSessionId(), tool, kinds, count); }
		catch { deps.error("audit-failed"); }
		if (ctx.hasUI) {
			try { ctx.ui.notify(notice, "warning"); }
			catch { deps.error("notify-failed"); }
		}
	}
	return {
		sessionStart(event: { reason?: string }, ctx: ExtensionContext) {
			roles.start(ctx.sessionManager.getSessionId(), event.reason);
		},
		async toolCall(event: { toolName: string; input: Record<string, unknown> }, ctx: ExtensionContext) {
			const envelopeToolName = event.toolName;
			try {
				return await shellGuard(async (event: { toolName: string; input: Record<string, unknown> }, ctx: ExtensionContext, executionCwd: string) => {
					if (event.toolName !== "bash") return;
					const config = active(ctx);
					if (!config?.blockCommands) return;
					const matched = commandRule(String(event.input.command ?? ""));
					if (!matched) return;
					const verdict = deps.cratisSecrets(executionCwd, String(event.input.command ?? ""));
					if (verdict && verdict !== "none") {
						if ((verdict === true || verdict === "blocked") && envelopeToolName !== "bash") {
							deps.decision("secrets", "deny", matched.name);
							return { block: true as const, reason: blockReason(matched) };
						}
						deps.decision("secrets", "stand-down:cratis-hook", matched.name);
						return;
					}
					if (deps.guardOff()) { deps.decision("secrets", "allow:guard-off", matched.name); return; }
					const reason = blockReason(matched);
					if (deps.orchestrated(ctx.cwd) || !ctx.hasUI) {
						deps.decision("secrets", "deny", matched.name);
						return { block: true as const, reason };
					}
					const { choice } = await deps.select(ctx.ui, "secrets", reason, [RUN_ANYWAY, "Block"], "deny", { cwd: ctx.cwd });
					const allow = choice === RUN_ANYWAY;
					deps.decision("secrets", allow ? "allow" : "deny", matched.name);
					return allow ? undefined : { block: true as const, reason };
				}, (_event, ctx) => !!active(ctx)?.blockCommands && !deps.guardOff())(event, ctx);
			} catch {
				deps.error("tool-call-failed");
				return undefined;
			}
		},
		toolResult<T extends { type: string; text?: string }>(event: { toolName: string; content: T[]; input?: Record<string, unknown>; details?: unknown; isError?: boolean }, ctx: ExtensionContext) {
			const config = active(ctx);
			if (!config?.redactResults) return;
			let count = 0, lineBase = 0, withheld = false;
			const findings: Finding[] = [];
			const kinds = new Set<string>();
			function addFindings(result: Scan, original: string): void {
				for (const finding of result.findings ?? []) {
					if (findings.length < MAX_FINDINGS) findings.push({ kind: finding.kind, line: lineBase + finding.line, ...(finding.via ? { via: finding.via } : {}) });
				}
				// Text parts are conceptually joined with one LF, ignoring non-text parts.
				for (const char of original) if (char === "\n") lineBase++;
				lineBase++;
			}
			const content = event.content.map(part => {
				if (part.type !== "text" || typeof part.text !== "string") return part;
				const result = inspect(part.text, config, true);
				addFindings(result, part.text);
				count += result.count;
				withheld ||= result.skipped;
				for (const kind of result.kinds) kinds.add(kind);
				return result.count || result.skipped ? { ...part, text: result.text } : part;
			});
			if (!count && !withheld) return;
			let notice = WITHHELD_NOTICE;
			if (count) {
				notice = resultNotice({ count, kinds: [...kinds].filter(kind => kind !== WITHHELD_KIND), findings }, event, { sensitive: pathSensitive, fallback: summary, cwd: ctx.cwd });
				const last = content.findLastIndex(part => part.type === "text");
				content[last] = { ...content[last], text: content[last].text + "\n" + notice };
			}
			report(ctx, event.toolName, [...kinds], count, notice);
			return { content };
		},
		input(event: { text: string }, ctx: ExtensionContext) {
			const config = active(ctx);
			if (!config?.redactInput) return;
			const result = inspect(event.text, config);
			if (!result.count && !result.skipped) return;
			report(ctx, "input", result.kinds, result.count, result.skipped ? WITHHELD_NOTICE : INPUT_NOTICE);
			return { action: "transform" as const, text: result.text };
		},
	};
}
