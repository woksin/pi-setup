import { closeSync, openSync, readSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expand, laneDir, type Config } from "./config.ts";
import type { LanesCtx } from "./ctx.ts";
import { sessionDirFor } from "./names.ts";
import { runningPi } from "./processes.ts";
export function laneTarget(id: string, c: Config, root: string, ctx: LanesCtx) {
  const coordinator = id === "coordinator" || id === c.coordinator.id;
  const lane = c.lanes.find((l) => l.id === id);
  if (!coordinator && !lane) throw new Error(`lane not found: ${id}`);
  const cwd = coordinator ? expand(c.coordinator.cwd, c, root, ctx.home) : laneDir(lane!, c, root, ctx);
  return { id: coordinator ? c.coordinator.id : id, cwd, coordinator, lane };
}
export function isChildSession(path: string): boolean {
  try {
    const fd = openSync(path, "r");
    try {
      const bytes = Buffer.alloc(16 * 1024);
      const n = readSync(fd, bytes, 0, bytes.length, 0);
      const end = bytes.subarray(0, n).indexOf(10);
      const header = JSON.parse(bytes.toString("utf8", 0, end < 0 ? n : end));
      return header?.type === "session" && Boolean(header.parentSession);
    } finally { closeSync(fd); }
  } catch { return false; } // Only a child header is evidence to exclude the file.
}
/** Child writes count as activity unless the caller is showing the main session's age. */
export function idleMinutes(cwd: string, ctx: LanesCtx, { mainOnly = false } = {}): number | undefined {
  try {
    const dir = sessionDirFor(cwd, ctx.piAgentDir);
    let latest = -Infinity;
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const st = statSync(path);
      if (!st.isFile() || st.mtimeMs <= latest) continue;
      if (!mainOnly || !isChildSession(path)) latest = st.mtimeMs;
    }
    return latest === -Infinity ? undefined : Math.max(0, Math.floor((ctx.now().getTime() - latest) / 60000));
  } catch { return undefined; }
}
export async function piIn(cwd: string, ctx: LanesCtx): Promise<number | undefined> {
  const processes = await runningPi(ctx);
  try { return processes.find((p) => p.cwd === ctx.realpath(cwd))?.pid; } catch { return undefined; }
}
