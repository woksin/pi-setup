import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BACKENDS, UsageError, type Config } from "./config.ts";
import type { LanesCtx } from "./ctx.ts";

export const shellQuote = (s: string): string => `'${s.replace(/'/g, "'\\''")}'`;
export const appleScriptString = (s: string): string => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r");
export function detectBackend(configured: string, ctx: Pick<LanesCtx, "env" | "platform">): string {
  if (!BACKENDS.includes(configured)) throw new UsageError("invalid terminal.backend");
  if (configured !== "auto") return configured;
  if (ctx.env.TMUX) return "tmux";
  if (ctx.platform === "darwin" && ctx.env.TERM_PROGRAM === "iTerm.app") return "iterm";
  if (ctx.platform === "darwin" && ctx.env.TERM_PROGRAM === "Apple_Terminal") return "terminal-app";
  return "print";
}
export function launchCommand(c: Config, root: string, cwd: string, id: string, _prompt: string, _wrapper: string, messages: string, launcher = [process.execPath, fileURLToPath(new URL("./cli.ts", import.meta.url))], opts: Record<string, string> = {}): string {
  const unset = c.launch.unsetEnv.map((name) => `-u ${name}`).join(" ");
  const args = [...launcher, "--dir", root, "run", id];
  if (opts["from-handoff"]) args.push("--from-handoff", opts["from-handoff"]);
  if (opts["handoff-digest"]) args.push("--handoff-digest", opts["handoff-digest"]);
  return `cd ${shellQuote(cwd)} && env ${unset ? `${unset} ` : ""}PI_ORCH_ID=${id} LANES_DIR=${shellQuote(root)} INBOX_DIR=${shellQuote(messages)} LANE_STATUS_DIR=${shellQuote(join(messages, "status"))} ${args.map(shellQuote).join(" ")}`;
}
function appleScriptTabCommand(command: string): string {
  const delay = 30;
  // Exit cleanly so profiles that close on a clean shell exit also close this tab.
  return appleScriptString(`${command} || { printf '\\nLane launch failed (exit %s); this shell will exit in %s seconds.\\n' "$?" ${delay} >&2; sleep ${delay}; exit 0; }`);
}
interface Launch { id: string; cwd: string; command: string }
export interface TerminalBackend {
  quit(ctx: LanesCtx, tty: string, beforeSend: () => Promise<void>): Promise<"sent" | "not-found">;
  start(ctx: LanesCtx, launch: Launch): Promise<number>;
  nudge(ctx: LanesCtx, input: { tty: string; text: string }, beforeSend?: () => Promise<void>): Promise<"sent" | "not-found">;
}
export function terminalBackend(name: string): TerminalBackend {
  if (!BACKENDS.includes(name) || name === "auto") throw new UsageError("invalid terminal.backend");
  return { quit: (ctx, tty, guard) => nudgeTerminal(name, ctx, { tty, text: "/quit" }, guard), nudge: (ctx, input, guard) => nudgeTerminal(name, ctx, input, guard), async start(ctx, { id, cwd, command }) {
    if (name === "print") { ctx.out(command); return 0; }
    let cmd: string; let args: string[];
    if (name === "terminal-app") {
      cmd = "osascript"; args = ["-e", `tell application "Terminal"
set launchedTab to do script "${appleScriptTabCommand(command)}"
if launchedTab is missing value then error "Terminal did not return a launched tab"
activate
end tell
return "launched"`];
    } else if (name === "iterm") {
      cmd = "osascript"; args = ["-e", `tell application "iTerm2"\ncreate window with default profile\ntell current session of current window to write text "${appleScriptTabCommand(command)}"\nactivate\nend tell`];
    } else {
      cmd = "tmux";
      if (ctx.env.TMUX) args = ["new-window", "-n", id, "-c", cwd];
      else {
        const exists = (await ctx.run("tmux", ["has-session", "-t", "lanes"], { timeoutMs: 10000 })).code === 0;
        args = exists ? ["new-window", "-t", "lanes", "-n", id, "-c", cwd] : ["new-session", "-d", "-s", "lanes", "-n", id, "-c", cwd];
      }
      args.push(`sh -c ${shellQuote(command)}`);
    }
    const result = await ctx.run(cmd, args, { timeoutMs: 30000 });
    if (result.code !== 0) { ctx.err(`${cmd} failed: ${result.stderr.trim()}`); ctx.out(command); return 1; }
    if (name === "terminal-app" && result.stdout.trim() !== "launched") {
      ctx.err("terminal-app did not confirm launch. If no tab opened, run the printed command manually.");
      ctx.out(command);
      return 1;
    }
    if (name === "tmux" && !ctx.env.TMUX) ctx.out("attach with: tmux attach -t lanes");
    return 0;
  } };
}

async function nudgeTerminal(name: string, ctx: LanesCtx, { tty, text }: { tty: string; text: string }, beforeSend?: () => Promise<void>): Promise<"sent" | "not-found"> {
  if (!/^[A-Za-z0-9/]+$/.test(tty)) throw new UsageError("invalid tty");
  if (name === "print") return "not-found";
  if (name === "tmux") {
    const panes = await ctx.run("tmux", ["list-panes", "-a", "-F", "#{pane_tty} #{pane_id}"], { timeoutMs: 10000 });
    if (panes.code !== 0) throw new Error("tmux list-panes failed");
    const pane = panes.stdout.split("\n").map((s) => s.trim().split(/\s+/)).find(([t]) => t === `/dev/${tty}`)?.[1];
    if (!pane) return "not-found";
    await guardQuit(beforeSend);
    for (const args of [["send-keys", "-t", pane, "-l", "--", text], ["send-keys", "-t", pane, "Enter"]]) {
      if ((await ctx.run("tmux", args, { timeoutMs: 10000 })).code !== 0) throw new Error("tmux send-keys failed");
    }
    return "sent";
  }
  const escaped = appleScriptString(text);
  // Some windows have no tabs. Guard lookup per window, but let send errors propagate.
  const script = name === "terminal-app"
    ? `tell application "Terminal"
  repeat with w in windows
    set targetTab to missing value
    try
      repeat with t in tabs of w
        if tty of t is "/dev/${tty}" then
          set targetTab to contents of t
          exit repeat
        end if
      end repeat
    end try
    if targetTab is not missing value then
      do script "${escaped}" in targetTab
      return "sent"
    end if
  end repeat
  return "not-found"
end tell`
    : `tell application "iTerm2"
  repeat with w in windows
    set targetSession to missing value
    try
      repeat with t in tabs of w
        repeat with s in sessions of t
          if tty of s is "/dev/${tty}" then
            set targetSession to contents of s
            exit repeat
          end if
        end repeat
        if targetSession is not missing value then exit repeat
      end repeat
    end try
    if targetSession is not missing value then
      tell targetSession to write text "${escaped}"
      return "sent"
    end if
  end repeat
  return "not-found"
end tell`;
  await guardQuit(beforeSend);
  const result = await ctx.run("osascript", ["-e", script], { timeoutMs: 10000 });
  if (result.code !== 0) throw new Error(`osascript failed: ${result.stderr.trim()}`);
  return result.stdout.trim() === "sent" ? "sent" : "not-found";
}

async function guardQuit(guard?: () => Promise<void>): Promise<void> { if (guard) await guard(); }
