/**
 * brief-capture — records which version of a brief or plan each subagent was started with.
 * Before a subagent's turn starts, every brief its prompt names is copied to `~/.pi/agent/brief-captures/<sha256>.md`
 * and a `brief-capture` entry (path, hash, status) is added to the subagent's session file. Entries never reach the model.
 * Off until you create that directory; delete it to turn capture off and remove the copies. Logic: lib/brief-capture.ts.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { captureBriefs, captureEnabled, pruneCaptures } from "../lib/brief-capture.ts";
import { logError, processRoles } from "../lib/output-cap.ts";

const PRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000;
let lastPrune = 0;

export default function (pi: ExtensionAPI) {
	const roles = processRoles();
	pi.on("session_start", (event, ctx) => {
		try { roles.start(ctx.sessionManager.getSessionId(), event.reason); }
		catch (e) { logError("brief-capture", "session_start", e); }
	});
	pi.on("before_agent_start", (event, ctx) => {
		try {
			if (roles.role(ctx.sessionManager.getSessionId()) !== "subagent" || !captureEnabled()) return;
			// An in-memory session keeps no entry, so nothing could ever lead to the copy.
			if (!ctx.sessionManager.getSessionFile()) return;
			const record = captureBriefs(event.prompt, ctx.cwd);
			if (record) pi.appendEntry("brief-capture", record);
			if (Date.now() - lastPrune > PRUNE_INTERVAL_MS) {
				lastPrune = Date.now();
				pruneCaptures();
			}
		} catch (e) { logError("brief-capture", "before_agent_start", e); }
	});
}
