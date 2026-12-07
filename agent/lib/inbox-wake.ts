import { execFile } from "node:child_process";
import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const watchTimeoutMs = 30_000;

export function inboxWakeConfig(env: NodeJS.ProcessEnv) {
	const lane = env.PI_LANE_ID || env.PI_ORCH_ID;
	const seconds = Number(env.INBOX_WAKE_SECONDS?.trim() || "120");
	if (!lane || !/^[A-Z][A-Za-z0-9_-]{0,31}$/.test(lane) || seconds === 0) return;
	const agentDir = env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
	const executable = join(agentDir, "bin", "inbox-watch");
	try {
		if (!statSync(executable).isFile()) return;
		accessSync(executable, constants.X_OK);
	} catch {
		return;
	}
	const intervalMs = seconds > 0 && seconds * 1000 <= 2_147_483_647 ? seconds * 1000 : 120_000;
	return { lane, executable, agentDir, intervalMs };
}

const HOUR_MS = 3_600_000;

/**
 * Cutoff (epoch seconds) for inbox-watch's first run without a marker: files changed after it are
 * reported instead of being baselined silently. The earlier of the last assistant turn and 6 h ago
 * (default `INBOX_WAKE_FIRST_RUN_HOURS`), never more than 24 h back.
 */
export function firstRunSince(entries: readonly any[], nowMs: number, env: NodeJS.ProcessEnv = {}): number {
	const hours = Number(env.INBOX_WAKE_FIRST_RUN_HOURS?.trim() || "6");
	const window = Number.isFinite(hours) && hours >= 0 ? Math.min(hours, 24) * HOUR_MS : 6 * HOUR_MS;
	let lastTurn = Number.POSITIVE_INFINITY;
	for (let i = entries.length - 1; i >= 0; i--) {
		const entry = entries[i];
		if (entry?.type !== "message" || entry.message?.role !== "assistant") continue;
		const at = Date.parse(entry.timestamp);
		if (Number.isFinite(at)) lastTurn = at;
		break;
	}
	const since = Math.max(nowMs - 24 * HOUR_MS, Math.min(lastTurn, nowMs - window));
	return Math.floor(since / 1000);
}

export function handoffActive(sessionId: string, agentDir: string): boolean {
	try {
		const path = join(agentDir, "context-budget", "status", `${sessionId}.json`);
		const status = JSON.parse(readFileSync(path, "utf8"));
		return !status.projected && ["handoff-required", "handoff-pending-commit", "compacting", "fallback-armed"].includes(status.phase);
	} catch {
		return false;
	}
}

type WatchError = Error & { code?: string | number | null; killed?: boolean };
export type ExecWatch = (
	file: string,
	args: string[],
	options: { env: NodeJS.ProcessEnv; timeout: number; encoding: "utf8" },
	done: (error: WatchError | null, stdout: string, stderr: string) => void,
) => void;

export function inboxFiles(file: string, lane: string, env: NodeJS.ProcessEnv, exec: ExecWatch = execFile): Promise<string[]> {
	return new Promise((resolve, reject) => {
		// inbox-watch owns directory resolution, recipient matching, and the marker.
		exec(file, [lane], { env, timeout: watchTimeoutMs, encoding: "utf8" }, (error, stdout, stderr) => {
			if (!error) resolve(stdout.split("\n").filter(Boolean));
			else if (error.code === 1) resolve([]);
			else if (error.killed) reject(new Error(`inbox-watch timed out after ${watchTimeoutMs / 1000} s`));
			else reject(new Error(`inbox-watch (${error.code ?? "error"}): ${stderr.trim() || error.message}`));
		});
	});
}

export function wakeContent(lane: string, files: string[]): string {
	const limit = 20;
	const lines = [`New inbox message(s) for ${lane}:`, ...files.slice(0, limit)];
	if (files.length > limit) lines.push(`(${files.length - limit} more)`);
	lines.push("Read and act on them; the inbox is watched automatically, so no job_watch is needed for the inbox.");
	return lines.join("\n");
}
