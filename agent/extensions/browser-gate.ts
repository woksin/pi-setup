/**
 * browser-gate — starts pi-browser-use and exposes its `browser_*` tools on `browser_enable` or transcript resume.
 * It also hides tools registered by legacy, unfiltered pi-browser-use installs.
 * Opt out with PI_BROWSER_GATE=off or browser-gate.json {"mode":"eager"}. Never throws into the session.
 */
import { buildSessionContext, getAgentDir, type ExtensionAPI, type SessionStartEvent } from "@earendil-works/pi-coding-agent";
import { desiredActive, enabledFromTranscript, LOADER_NAME, loadGateConfig, splitBrowserTools, type GateMode } from "../lib/browser-gate.ts";
import { deferBrowserUse, filteredBrowserUse, type LoadBrowserUse } from "../lib/deferred-browser-use.ts";

export const GUIDELINE = "browser_* skills: call browser_enable before any browser_* tool.";
const text = (value: string) => [{ type: "text" as const, text: value }];

const readMessages = (ctx: any): any[] => buildSessionContext(ctx.sessionManager.getBranch()).messages;

export function registerBrowserGate(
	pi: ExtensionAPI, messagesOf: (ctx: any) => any[] = readMessages, loadBrowserUse?: LoadBrowserUse,
): void {
	if (typeof pi.getAllTools !== "function" || typeof pi.getActiveTools !== "function" || typeof pi.setActiveTools !== "function") return;
	const startBrowser = loadBrowserUse && deferBrowserUse(pi, loadBrowserUse);
	let startForSession: (() => Promise<void> | void) | undefined;
	let enabled = false;
	let seen: string[] = [];
	let mode: GateMode | undefined; // latched at session_start so a config flip mid-session never strands hidden tools
	const browserNames = () => splitBrowserTools(pi.getAllTools());
	const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((name, i) => name === b[i]);

	const apply = () => {
		try {
			mode ??= loadGateConfig().mode;
			const active = pi.getActiveTools();
			const next = desiredActive({ active, browserNames: browserNames(), seen, enabled, mode, deferred: Boolean(startBrowser) });
			seen = next.seen;
			if (!sameSet(next.active, active)) pi.setActiveTools(next.active);
		} catch { /* the gate must never disturb a turn */ }
	};
	/** Latches enablement and activates every registered browser tool; tools registered later are activated by apply(). */
	const enable = (names: string[]) => {
		enabled = true;
		seen = [...new Set([...seen, ...names])];
		const active = pi.getActiveTools();
		const next = [...new Set([...active, ...names])];
		if (!sameSet(next, active)) pi.setActiveTools(next);
	};
	const fromSession = async (ctx: any, isStart: boolean) => {
		try {
			if (isStart && mode === "eager") await startForSession?.();
			// Keep legacy eager tools on old transcripts, but don't start a deferred runtime without evidence of browser use.
			const keepLegacyTools = isStart && !startBrowser;
			if (!enabled && enabledFromTranscript(messagesOf(ctx), keepLegacyTools)) {
				await startForSession?.();
				enable(browserNames());
			}
		} catch { /* keep the in-memory state */ }
		apply();
	};

	const parameters: any = { type: "object", properties: {}, additionalProperties: false };
	pi.registerTool({
		name: LOADER_NAME,
		label: "Enable browser tools",
		description: "Enable the pi-browser-use browser_* tools (pages, screenshots, console, network). Does not open anything. Tools are available on the next model request.",
		promptSnippet: "If you need to drive a browser (pages, screenshots, console, network), call browser_enable first; browser_* tools appear on the next model request.",
		promptGuidelines: [GUIDELINE],
		parameters,
		async execute() {
			try {
				await startForSession?.();
				const names = browserNames();
				if (names.length === 0) return { isError: true, content: text("No browser_* tools are registered (pi-browser-use not loaded or not started)."), details: { enabled: [] } };
				enable(names);
				return { content: text(`Enabled: ${names.join(", ")}.`), details: { enabled: names } };
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				return { isError: true, content: text(`Activation failed: ${message}.`), details: { error: message } };
			}
		},
	});

	pi.on("session_start", (event: SessionStartEvent, ctx) => {
		enabled = false;
		seen = [];
		mode = loadGateConfig().mode;
		startForSession = startBrowser && (() => startBrowser(event, ctx));
		return fromSession(ctx, true);
	});
	pi.on("session_tree", (_event, ctx) => fromSession(ctx, false));
	pi.on("before_agent_start", () => { apply(); });
}

export default function (pi: ExtensionAPI) {
	registerBrowserGate(pi, readMessages, filteredBrowserUse(getAgentDir()));
}
