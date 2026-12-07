import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { firstRunSince, handoffActive, inboxFiles, inboxWakeConfig, wakeContent, type ExecWatch } from "../lib/inbox-wake.ts";
import { parkedStatus } from "./inbox-rearm.ts";

type Config = NonNullable<ReturnType<typeof inboxWakeConfig>>;
type Session = {
	ctx: ExtensionContext;
	config: Config;
	env: NodeJS.ProcessEnv;
	id: string;
	holds: Set<"compaction" | "tree">;
	warnings: Set<string>;
	pending: string[];
};

type Options = {
	env?: NodeJS.ProcessEnv;
	exec?: ExecWatch;
	later?: (fn: () => void, ms: number) => () => void;
	now?: () => number;
};

function after(fn: () => void, ms: number): () => void {
	const timer = setTimeout(fn, ms).unref();
	return () => clearTimeout(timer);
}

export function createInboxWake(opts: Options = {}) {
	return function inboxWake(pi: ExtensionAPI): void {
		const env = opts.env ?? process.env;
		const later = opts.later ?? after;
		let active: Session | undefined;
		let cancelTimer: (() => void) | undefined;
		let running = false;

		function held(session: Session): boolean {
			const { lane, agentDir } = session.config;
			return session.holds.size > 0 || !!parkedStatus(lane, env) || handoffActive(session.id, agentDir);
		}

		function warn(session: Session, error: unknown): void {
			const message = error instanceof Error ? error.message : String(error);
			if (active !== session || session.warnings.has(message)) return;
			session.warnings.add(message);
			try { session.ctx.ui.notify(`Inbox wake: ${message}`, "warning"); } catch { /* Context may be stale. */ }
		}

		async function poll(session: Session): Promise<void> {
			if (running) return;
			running = true;
			const { lane, executable } = session.config;
			try {
				if (held(session)) return;
				// A hold can start during a scan. Keep any files it already consumed for later delivery.
				if (!session.pending.length) session.pending = await inboxFiles(executable, lane, session.env, opts.exec);
				if (active !== session || !session.pending.length || held(session)) return;
				const files = session.pending;
				pi.sendMessage({ customType: "inbox-wake", content: wakeContent(lane, files), display: true, details: { lane, files } },
					{ triggerTurn: true, deliverAs: "followUp" });
				session.pending = [];
			} catch (error) {
				warn(session, error);
			} finally {
				running = false;
			}
		}

		function schedule(session: Session, delayMs: number): void {
			cancelTimer = later(() => {
				if (active !== session) return;
				schedule(session, session.config.intervalMs);
				void poll(session);
			}, delayMs);
		}

		function stop(): void {
			active = undefined;
			cancelTimer?.();
			cancelTimer = undefined;
		}

		pi.on("session_start", (_event, ctx) => {
			stop();
			if (!ctx.hasUI) return;
			const config = inboxWakeConfig(env);
			if (!config) return;
			// Without a marker, inbox-watch reports messages since this cutoff instead of swallowing them.
			const since = firstRunSince(ctx.sessionManager.getBranch?.() ?? [], (opts.now ?? Date.now)(), env);
			const sessionEnv = { ...env, INBOX_FIRST_RUN_SINCE: String(since) };
			active = { ctx, config, env: sessionEnv, id: ctx.sessionManager.getSessionId(), holds: new Set(), warnings: new Set(), pending: [] };
			schedule(active, 5000);
		});
		pi.on("session_before_compact", () => { active?.holds.add("compaction"); });
		pi.on("session_compact", () => { active?.holds.delete("compaction"); });
		pi.on("session_compact_failed", () => { active?.holds.delete("compaction"); });
		pi.on("session_before_tree", () => { active?.holds.add("tree"); });
		pi.on("session_tree", () => { active?.holds.delete("tree"); });
		pi.on("agent_start", () => { active?.holds.delete("tree"); }); // As in pi-questions, handles cancelled navigation.
		pi.on("session_shutdown", stop);
	};
}

export default createInboxWake();
