import type { ExtensionAPI, ExtensionContext } from "@mariozechner/pi-coding-agent";
import { assessPublication, identity, type Context } from "../lib/lane-policy.ts";
import { publicationDecision } from "../lib/candidate-guard.ts";
import { managedPublication, managedTrainNotice, standalonePublicationCheck, type ManagedDecision } from "../lib/train-publication.ts";
import { publish } from "../lib/publisher.ts";
import type { PublishResult } from "../lib/publisher.ts";
import { InvalidRequest, kindSummary, parseCli, publishRequestSchema, validateRequest, type PublishRequest } from "../lib/publish-request.ts";
import { isOrchestrated, orchLog } from "../lib/orchestration.ts";

export interface PublishServices {
	admit?: typeof assessPublication;
	candidate?: typeof publicationDecision;
	send?: typeof publish;
	env?: NodeJS.ProcessEnv;
	root?: (cwd: string) => string | undefined;
}
function fixed(code: string, detail?: string) {
	return { content: [{ type: "text" as const, text: `publish: ${code}` + (detail ? `\ndetail: ${detail}` : "") }], details: { code, ...(detail ? { detail } : {}) }, isError: true };
}
function adapterFailure(step: "cwd-unavailable" | "publish-threw", error: unknown) {
	const code = (error as { code?: unknown } | null)?.code;
	const errno = typeof code === "string" && /^E[A-Z0-9_]{2,19}$/.test(code) ? ` ${code}` : "";
	return fixed("adapter-failed", step + errno);
}
function invalidResult(error: unknown) {
	return fixed("invalid-request", error instanceof InvalidRequest ? error.detail : undefined);
}
function publicationDetails(result: PublishResult) {
	return { code: result.code, ...(result.detail ? { detail: result.detail } : {}), ...(result.diagnostics ? { diagnostics: result.diagnostics } : {}) };
}
function rendered(result: PublishResult): string {
	const text = result.text + (result.detail ? `\ndetail: ${result.detail}` : "");
	if (!result.diagnostics) return text;
	const { source, findings, count } = result.diagnostics;
	const lines = findings.map(finding => `${source}: line ${finding.line} ${finding.kind}`);
	return [text, ...lines, `findings: ${count}`].join("\n");
}
const actorFor = (ctx: ExtensionContext): Context => ({ cwd: ctx.cwd, session: ctx.sessionManager.getSessionId() });
const sameActor = (a: Context, b: Context) => a.cwd === b.cwd && a.session === b.session;
function unchanged(next: Exclude<ManagedDecision, { kind: "deny" }>, admitted: ManagedDecision): boolean {
	if (admitted.kind === "deny") return false;
	if (next.kind === "not-managed" || admitted.kind === "not-managed") return next.kind === admitted.kind;
	return next.revision === admitted.revision && next.via === admitted.via && next.evidence === admitted.evidence;
}
function recheckPublication(request: PublishRequest, ctx: ExtensionContext, actor: Context, admitted: ManagedDecision) {
	if (request.kind !== "pr-create" && request.kind !== "api") return;
	return async () => {
		const current = actorFor(ctx);
		const next = await managedPublication(request, current);
		if (next.kind === "deny") return next.reason;
		if (!unchanged(next, admitted)) return "train-policy-changed";
		if (next.kind === "allow" && !sameActor(actor, current)) return "train-policy-changed";
	};
}
async function executePublication(value: unknown, signal: AbortSignal | undefined, ctx: ExtensionContext, services: PublishServices) {
	let request;
	try { request = validateRequest(value); } catch (error) { return invalidResult(error); }
	try {
		const actor = actorFor(ctx);
		const managed = await managedPublication(request, actor);
		if (managed.kind === "deny") return fixed("admission-denied", managed.reason);
		if ((services.admit ?? assessPublication)(request, actor)) return fixed("admission-denied");
		const candidate = managed.kind === "allow" ? {} : await (services.candidate ?? publicationDecision)(request, { cwd: ctx.cwd, env: services.env ?? process.env, orchestrated: isOrchestrated(services.env ?? process.env, ctx.cwd) });
		if (candidate.block) return fixed("admission-denied");
		if (candidate.log) orchLog("publish", "allow", "candidate-exception");
		if (candidate.warn) orchLog("publish", "warn", "candidate-warning");
		const beforeSend = recheckPublication(request, ctx, actor, managed);
		const result = await (services.send ?? publish)(request, { cwd: ctx.cwd, repoRoot: (services.root ?? (cwd => identity(cwd)?.root))(ctx.cwd), signal, beforeSend });
		const warning = candidate.warn ? "\npublish: candidate-warning" : "";
		return { content: [{ type: "text" as const, text: rendered(result) + warning }],
			details: publicationDetails(result), isError: result.isError };
	} catch (error) { return adapterFailure("publish-threw", error); }
}
export default function publishExtension(pi: ExtensionAPI, services: PublishServices = {}) {
	pi.registerTool({
		name: "publish", label: "Publish", description: "Publish GitHub text from typed fields after authority admission and exact captured-byte scanning. Prefer bodyFile created with write. api: arrays/objects of objects need a JSON bodyFile (no fields); fields are flat gh -f/-F values. No shell, scan override or arbitrary gh flags. Optional host (repository kinds and api only) targets GitHub Enterprise; default github.com. It needs a stored `gh auth login --hostname HOST` credential; env tokens are never sent to it. Required fields: " + kindSummary(),
		parameters: publishRequestSchema as any,
		execute: (_id: string, value: unknown, signal: AbortSignal | undefined, _onUpdate: unknown, ctx: ExtensionContext) => executePublication(value, signal, ctx, services),
	} as any);
}
export const PUBLISH_HELP = [
	"Usage: pi-publish KIND --repo OWNER/REPO [--host HOST] --number N --body-file FILE ...",
	"       pi-publish check (--file FILE ... | --body-file FILE)",
	"Publish GitHub issue and PR text through the same typed validator and captured-byte scanner as the pi publish tool. Issues/comments are append-only: no issue body/title edits or editLast. Issue metadata and PR descriptions remain editable.",
	"Shell lane/candidate admission is separate. Use the publish tool from pi where possible.",
	"Payload errors name the resolved path; gh errors give exit code, category, HTTP status and a redacted API message.",
	"api: arrays/objects of objects need a JSON bodyFile (no fields); fields are flat gh -f/-F values.",
	"--host HOST targets a GitHub Enterprise host (default github.com). It needs a stored `gh auth login --hostname HOST` credential; env tokens are never sent to it.",
	"",
	"Examples:",
	"  pi-publish --help                      # this text, nothing is published",
	"  pi-publish check --file body.md        # scan a body file; publishes nothing",
	"  pi-publish issue-comment --repo OWNER/REPO --number 39 --body-file body.md   # state-changing: posts a comment",
	"  pi-publish issue-comment --repo OWNER/REPO --host ghe.example.com --number 39 --body-file body.md   # same, on a GitHub Enterprise host",
	"Exit codes:",
	"  0 ok",
	"  2 invalid request",
	"  3 secret scan refused the body",
	"  4 payload unreadable, cleanup failed or adapter failed",
	"    Adapter failures print a detail: step line (cwd-unavailable or publish-threw, with optional errno).",
	"  5 gh unavailable, failed, timed out or over the output limit, or the --host is not authenticated in gh",
	"  130 cancelled",
	"See also: docs/reference.md, README.md",
	"",
].join("\n");
function exitCode(result: PublishResult): number {
	if (!result.isError) return 0;
	if (result.code === "invalid-request") return 2;
	if (result.code === "scan-refused") return 3;
	if (result.code === "cancelled") return 130;
	return ["gh-unavailable", "gh-failed", "gh-timeout", "gh-output-limit", "host-unauthenticated"].includes(result.code) ? 5 : 4;
}
/** Standalone publishing has no SDK actor; shell hooks are not the writer boundary. */
export async function cliMain(argv: readonly string[], options: { signal?: AbortSignal; send?: typeof publish; cwd?: () => string } = {}): Promise<{ text: string; exitCode: number }> {
	let request;
	try { request = parseCli(argv); } catch (error) { return { text: invalidResult(error).content[0].text, exitCode: 2 }; }
	if (request.kind === "help") return { text: PUBLISH_HELP, exitCode: 0 };
	let cwd: string;
	try { cwd = (options.cwd ?? (() => process.cwd()))(); }
	catch (error) { return { text: adapterFailure("cwd-unavailable", error).content[0].text, exitCode: 4 }; }
	try {
		const check = standalonePublicationCheck(request, cwd);
		const refusal = () => {
			const reason = check?.();
			if (reason) return managedTrainNotice(reason);
		};
		const detail = refusal();
		if (detail) return { text: fixed("admission-denied", detail).content[0].text, exitCode: 4 };
		const beforeSend = check && (async () => refusal());
		const result = await (options.send ?? publish)(request, { cwd, repoRoot: identity(cwd)?.root, signal: options.signal, beforeSend });
		return { text: rendered(result), exitCode: exitCode(result) };
	} catch (error) { return { text: adapterFailure("publish-threw", error).content[0].text, exitCode: 4 }; }
}
