import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

type BranchEntry = ReturnType<ExtensionContext["sessionManager"]["getBranch"]>[number];
type Message = Extract<BranchEntry, { type: "message" }>["message"];

const INSTRUCTIONS = `Model fallback — continuation brief
You are continuing a session another model started; the earlier turns are your own history. Pick up exactly where it stopped.
Keep working until the user's request is done. Do not end the turn by announcing a next step: do it. Decide questions AGENTS.md ("Questions for the user") lets you decide yourself, and record the evidence. Stop only for human-only decisions (credentials, money, production access, legal, irreversible changes, majors, product direction); ask via user_questions. Re-arm any watches/jobs you were waiting on before ending a turn. Keep the same scope and authority; respect explicit stop conditions and approval gates. Do not restart work already in progress.`;

// Use conversational text only. Do not duplicate apparently sensitive turns, opaque tokens,
// tool results, images, private reasoning, or the failing provider's error text.
const SENSITIVE = /\b(?:credential\w*|pass(?:word|phrase)\w*|secrets?|bearer|authorization|api[-_ ]?keys?|tokens?|private[-_ ]?key)\b|\b\w*(?:_password|_secret|_token|_key)\s*[:=]|-----BEGIN |\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AKIA)[\w-]+|:\/\/[^\s/@]+:[^\s/@]+@/i;
const OPAQUE = /[\w+/=-]{32,}/;
const FILE_PATH = /^(?:(?:~|\.\.?)?\/)?(?:[\w.-]+\/)+[\w.-]+\.[a-z][a-z0-9]{0,9}$/i;

function isSensitive(text: string): boolean {
	if (SENSITIVE.test(text)) return true;
	return (text.match(/[\w./~+=-]+/g) ?? []).some(candidate => {
		const value = candidate.replace(/\.+$/, "");
		if (!OPAQUE.test(value)) return false;
		if (!FILE_PATH.test(value)) return true;
		// A long source path is fine; a long opaque segment inside it is not.
		return value.split(/[/.]/).some(part => OPAQUE.test(part) && !/^[a-z]{1,31}(?:[-_][a-z]{1,31})+$/.test(part));
	});
}

function textOf(content: unknown, limit: number, tail = false): string {
	if (typeof content === "string") return tail ? content.slice(-limit) : content.slice(0, limit);
	if (!Array.isArray(content)) return "";
	let text = "";
	for (let i = 0; i < content.length && text.length < limit; i++) {
		const block = content[tail ? content.length - 1 - i : i];
		if (block?.type !== "text" || typeof block.text !== "string") continue;
		const room = limit - text.length;
		const part = tail ? block.text.slice(-room) : block.text.slice(0, room);
		text = tail ? (part + (text ? "\n" + text : "")).slice(-limit) : ((text ? text + "\n" : "") + part).slice(0, limit);
	}
	return text;
}

function excerpt(content: unknown, limit: number): string {
	const text = textOf(content, 4096);
	if (isSensitive(text)) return "";
	const compact = text.replace(/\s+/g, " ").trim();
	return compact.length > limit ? `${compact.slice(0, limit - 1)}…` : compact;
}

const JOB_OWNERS = Symbol.for("pi-jobs.sessionOwners.v2");
const AGENT_REGISTRY = Symbol.for("pi-subagents:manager");
const MAX_WORK_ITEMS = 6;

type LiveJob = { id: string; kind: string; label?: string; status: string };
type LiveAgent = { status: string; rootSessionId?: string; handle?: string };

function safeName(name: unknown): string | undefined {
	return typeof name === "string" && /^[a-z0-9][a-z0-9 ._-]{0,47}$/i.test(name) && !isSensitive(name) ? name : undefined;
}

function runningWork(messages: readonly Message[], sessionId: string): string[] {
	const globals = globalThis as Record<symbol, unknown>;
	const owners = globals[JOB_OWNERS];
	const owner = owners instanceof Map ? owners.get(sessionId) as { version: number; manager?: { list?: () => LiveJob[] } } | undefined : undefined;
	const registry = globals[AGENT_REGISTRY] as { getRecord?: (id: string) => LiveAgent | undefined } | undefined;
	const work: string[] = [];
	if (owner?.version === 2) {
		for (const job of owner.manager?.list?.() ?? []) {
			if (work.length >= MAX_WORK_ITEMS) break;
			if (job.status !== "running" || !/^j\d{1,12}$/.test(job.id)) continue;
			const label = safeName(job.label);
			work.push(`${job.kind === "watch" || job.kind === "subscription" ? "watch" : "job"} ${job.id}${label ? ` (${label})` : ""}`);
		}
	}
	if (registry?.getRecord) {
		const seen = new Set<string>();
		for (const message of messages.slice(-60).reverse()) {
			if (work.length >= MAX_WORK_ITEMS) break;
			if (message.role !== "toolResult" || message.toolName !== "Agent") continue;
			const id = message.details?.agentId ?? message.details?.id;
			if (typeof id !== "string" || seen.has(id)) continue;
			seen.add(id);
			const agent = registry.getRecord(id);
			if (agent?.rootSessionId !== sessionId || !["running", "queued"].includes(agent.status)) continue;
			const name = safeName(agent.handle) ?? safeName(id);
			if (name) work.push(`subagent ${name} (${agent.status})`);
		}
	}
	return work;
}

export function continuationBrief(messages: readonly Message[], sessionId: string): string {
	const user = messages.findLast(m => m.role === "user");
	const assistant = messages.findLast(m => m.role === "assistant" && m.stopReason !== "error" && m.stopReason !== "aborted" && textOf(m.content, 512).trim());
	const ask = excerpt(user?.content, 600);
	const plan = excerpt(assistant?.role === "assistant" ? assistant.content : undefined, 400);
	const work = runningWork(messages, sessionId);
	return [
		INSTRUCTIONS,
		ask && `Latest user request (history excerpt): ${ask}`,
		plan && `Previous assistant text (history excerpt): ${plan}`,
		work.length && `Live work in this session: ${work.join(", ")}.`,
	].filter(Boolean).join("\n\n");
}

const HUMAN_ONLY = /\b(?:credentials?|pass(?:word|phrase)\w*|secrets?|api[- ]?keys?|tokens?|money|pay|purchas\w*|budget|billing|costs?|production|prod|deploy\w*|legal|licen[cs]\w*|major|breaking|irreversible|destructive|delet\w*|permissions?|access|security|scope|requirements?|product|priority|direction|user intent)\b/i;
const WAITING = /\b(?:user_questions|blocked|waiting (?:on|for)|wait for|pending approval|once you|(?:if|after) you (?:approve|confirm|provide|want)|need your (?:approval|permission|confirmation|decision)|watch (?:is )?(?:armed|running)|when the (?:job|child|watch|subagent) (?:finishes|completes|returns))\b/i;
const ROUTINE = /\b(?:tests?|specs?|lint|format(?:ter|ting)?|typo|naming|rename|helper|refactor|implementation|map|array|data structure|fixture|mock|smoke check|log level|error message)\b/i;

/** Use only explicit evidence in the latest reply; old task lists may no longer be current. */
export function unfinishedWork(content: unknown): string | undefined {
	const text = textOf(content, 8192, true).replace(/^[ \t]*(```|~~~)[\s\S]*?(?:^[ \t]*\1[^\n]*|$)/gm, "").replace(/^\s*>.*$/gm, "").trim();
	if (!text || WAITING.test(text)) return;
	const tail = text.split(/\n\s*\n/).at(-1)!.trim().replace(/\*\*/g, "");
	if (HUMAN_ONLY.test(tail) || /\b(?:no (?:remaining|further) (?:work|action)|nothing (?:else|left) to do|optional follow[- ]up)\b/i.test(tail)) return;
	if (/\?\s*$/.test(tail)) {
		const question = tail.split(/(?:[.!]\s+|\n)/).at(-1)!;
		const asksUser = /^(?:should|shall|can) (?:I|we)\b|^(?:do you want|would you (?:like|prefer))\b|^which\b.*\bshould (?:I|we)\b/i;
		if (asksUser.test(question) && ROUTINE.test(question)) {
			return "the last reply ended with a routine implementation question";
		}
		return;
	}
	if (/^(?:[ \t]*[-*+] |[ \t]*\d+\. )\[ \] +\S/m.test(tail)) return "the latest checklist still has unchecked items";
	if (/(?:^|[.!]\s+|\n)(?:next,? (?:I|we)(?: will|['’]ll)|(?:I|we)['’]ll now|(?:(?:I|we) )?will start|next:)\s*\S/i.test(tail)) {
		return "the last reply announced a next action";
	}
}
