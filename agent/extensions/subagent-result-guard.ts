/**
 * subagent-result-guard — avoid paying twice for a delivered subagent result.
 * A complete notification is the result; a truncated preview permits one fetch.
 * Explicit verbose conversation requests remain allowed. Raw task transcripts
 * must not be read through bash. Disable via /guards off subagent-results.
 * State follows delivered custom messages, not the earlier completion event.
 */
import { shellGuard } from "../lib/shell-invocations.ts";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { tmpdir } from "node:os";
import { realpathSync } from "node:fs";
import { resolve, sep } from "node:path";
import { isGuardOff } from "../lib/guards.ts";
import { integrityWarnings, overrideNotice, parseNotifications, type InvocationLike, type Notification } from "../lib/subagent-integrity.ts";
import { argsOf, executableCommands } from "./wait-guard.ts";
import { logError } from "../lib/output-cap.ts";
import { expandNotification, oversizedReport, type NotifyRecord } from "../lib/subagent-notify.ts";

const FETCH_HELP = "subagent-results: completion notification already delivered. Use that result; do not fetch it again. " +
  "A truncated preview permits only the first fetch. Use verbose: true only when you need the full conversation.";
const OUTPUT_HELP = "subagent-results: raw task transcript reads through bash are blocked. Use the completion notification, " +
  "or get_subagent_result once if its preview was truncated; use verbose: true when the full conversation is needed.";
const TRUNCATION = "...(truncated, use get_subagent_result for full output)";
const decode = (text: string) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

type RegistryRecord = NotifyRecord & { type?: string; handle?: string; alias?: string; sessionFile?: string; invocation?: InvocationLike };

/** The documented pi-subagents manager registry exposes records by id; fails open when absent. */
function registryRecord(id: string): RegistryRecord | undefined {
  const registry = (globalThis as Record<symbol, unknown>)[Symbol.for("pi-subagents:manager")] as
    { getRecord?: (id: string) => RegistryRecord | undefined } | undefined;
  return registry?.getRecord?.(id);
}

/** Rewrite the text of a custom subagent-notification message; returns the same object when unchanged. */
function expandMessage<T>(message: T, expand: (text: string) => string): T {
  const msg = message as { role?: string; customType?: string; content?: unknown } | undefined;
  if (msg?.role !== "custom" || msg.customType !== "subagent-notification") return message;
  if (typeof msg.content === "string") {
    const content = expand(msg.content);
    return content === msg.content ? message : { ...msg, content } as T;
  }
  if (!Array.isArray(msg.content)) return message;
  let changed = false;
  const content = msg.content.map(part => {
    if (part?.type !== "text" || typeof part.text !== "string") return part;
    const text = expand(part.text);
    if (text === part.text) return part;
    changed = true;
    return { ...part, text };
  });
  return changed ? { ...msg, content } as T : message;
}

export class ResultTracker {
  private delivered = new Map<string, { truncated: boolean; fetched: boolean }>();
  private aliases = new Map<string, string>();
  private observed = new Set<string>();
  /** Expansion is decided once per text: what the tracker judged complete is exactly what the model sees. */
  private expansions = new Map<string, string>();
  expand(text: string): string {
    let expanded = this.expansions.get(text);
    if (expanded === undefined) { expanded = expandNotification(text, registryRecord); this.expansions.set(text, expanded); }
    return expanded;
  }
  /** Called once per newly delivered notification (not for restored ones: set after restore). */
  onFresh?: (notification: Notification, record: RegistryRecord | undefined) => void;
  private replaying = false;
  /** Run history restore without firing onFresh (reload must not re-warn on old notifications). */
  replay(fn: () => void): void {
    this.replaying = true;
    try { fn(); } finally { this.replaying = false; }
  }

  clear(): void { this.delivered.clear(); this.aliases.clear(); this.observed.clear(); this.expansions.clear(); }
  alias(id: string, name: unknown): void {
    if (typeof name === "string" && name) this.aliases.set(name.replace(/^@/, ""), id);
  }
  restarted(ref: string): void {
    this.delivered.delete(this.aliases.get(ref) ?? ref);
  }
  /** Only called for messages actually entering this session's conversation. */
  notification(message: unknown): void {
    const msg = message as { role?: string; customType?: string; content?: unknown; timestamp?: number } | undefined;
    if (msg?.role !== "custom" || msg.customType !== "subagent-notification") return;
    const texts = typeof msg.content === "string" ? [msg.content] : Array.isArray(msg.content)
      ? msg.content.map(part => part?.type === "text" && typeof part.text === "string" ? part.text : "") : [];
    const original = texts.join("\n");
    const delivery = `${msg.timestamp ?? ""}\0${original}`;
    if (this.observed.has(delivery)) return;
    this.observed.add(delivery);
    // A preview expanded to the whole report counts as complete: no pointless fetch.
    const content = texts.map(text => this.expand(text)).join("\n");
    for (const match of content.matchAll(/<task-notification>([\s\S]*?)<\/task-notification>/g)) {
      const id = /<task-id>([^<]+)<\/task-id>/.exec(match[1])?.[1];
      const result = /<result>([\s\S]*?)<\/result>/.exec(match[1])?.[1];
      if (!id || result === undefined) continue;
      const key = decode(id);
      // message_end and before_agent_start may observe the same notification.
      const fresh = !this.delivered.has(key);
      if (fresh) this.delivered.set(key, { truncated: decode(result).endsWith(TRUNCATION), fetched: false });
      const record = registryRecord(key);
      this.alias(key, record?.handle);
      this.alias(key, record?.alias);
      if (fresh && !this.replaying) for (const n of parseNotifications(match[0])) this.onFresh?.(n, record);
    }
  }
  /** Reserve the one fetch at tool_call time, so parallel calls cannot both take it. */
  fetch(ref: string, verbose: boolean, wait = false): string | undefined {
    const key = ref.replace(/^@/, "");
    const id = this.aliases.get(key) ?? key;
    if (!wait) {
      const status = registryRecord(id)?.status;
      if (status === "running" || status === "queued") {
        return `subagent-results: ${id} is still running; you will be woken on completion — do not poll (use wait: true only if you must block)`;
      }
    }
    const state = this.delivered.get(id);
    if (!state) return undefined;
    if (!verbose && (!state.truncated || state.fetched)) return FETCH_HELP;
    state.fetched = true;
    return undefined;
  }
}

/** Mirrors pi-subagents' tmpdir()/pi-subagents-<uid>/<cwd>/<session>/tasks layout. */
export function isTaskOutput(path: string, cwd: string): boolean {
  const roots = [resolve(tmpdir())];
  try { roots.push(realpathSync(tmpdir())); } catch { /* lexical root still works */ }
  const normalized = resolve(cwd, path.replace(/^</, ""));
  return roots.some(root => {
    const relative = normalized.startsWith(root + sep) ? normalized.slice(root.length + 1).split(sep).join("/") : "";
    return /^pi-subagents-[^/]+\/.+\/tasks\/[^/]+\.output$/.test(relative);
  });
}

export function readsTaskOutput(command: string, cwd: string): boolean {
  return executableCommands(command).some(words => ["cat", "head", "tail", "less"].some(program => {
    const args = argsOf(words, program);
    return args?.some(arg => isTaskOutput(arg, cwd)) === true;
  }));
}

/** Measure reports over their briefed size (efficiency-errors.jsonl); never throws. */
export function reportOversize(n: Notification, record: RegistryRecord | undefined): void {
  if (typeof record?.result !== "string") return;
  const over = oversizedReport(record.result, record.type);
  if (over) logError("subagent-result-guard", "oversized-report", new Error(`${record.type ?? "agent"} ${n.id} report ${over.chars} chars > ${over.limit}`));
}

export default function (pi: ExtensionAPI) {
  const tracker = new ResultTracker();
  // Integrity warnings: visible, no turn trigger; reach the model on its next turn.
  tracker.onFresh = (n, record) => {
    reportOversize(n, record);
    if (isGuardOff("subagent-results")) return;
    for (const warning of integrityWarnings(n, record)) {
      pi.sendMessage({ customType: "subagent-integrity", content: warning, display: true }, { triggerTurn: false, deliverAs: "nextTurn" });
    }
  };
  let unsubscribe: (() => void) | undefined;
  pi.on("session_start", (_event, ctx) => {
    tracker.clear();
    unsubscribe?.();
    unsubscribe = pi.events.on("subagents:started", data => {
      const id = (data as { id?: string })?.id;
      if (id) tracker.restarted(id);
    });
    // Restore notifications and fetch reservations after /reload, on the active branch only.
    tracker.replay(() => { for (const entry of ctx.sessionManager.getBranch()) {
      if (entry.type === "custom_message") tracker.notification({ ...entry, role: "custom" });
      if (entry.type !== "message") continue;
      tracker.notification(entry.message);
      const msg = entry.message;
      if (msg.role === "toolResult") for (const call of msg.nestedCalls?.calls ?? []) {
        const input = call.arguments as { agent_id?: string; verbose?: boolean } | undefined;
        if (call.name === "get_subagent_result" && input?.agent_id) tracker.fetch(input.agent_id, input.verbose === true, true);
      }
      if (msg.role === "assistant") for (const part of msg.content) {
        if (part.type !== "toolCall") continue;
        const input = part.arguments as { agent_id?: string; verbose?: boolean; resume?: string };
        if (part.name === "get_subagent_result" && input.agent_id) tracker.fetch(input.agent_id, input.verbose === true, true);
        if (part.name === "Agent" && input.resume) tracker.restarted(input.resume);
      }
    } });
  });
  pi.on("session_shutdown", () => { unsubscribe?.(); unsubscribe = undefined; });
  pi.on("message_end", event => { tracker.notification(event.message); });
  // Context-only custom messages can bypass extension message_end (e.g. sendMessage
  // without triggerTurn). Observe them at the actual model-delivery boundary too.
  pi.on("context", event => {
    for (const message of event.messages) tracker.notification(message);
    if (isGuardOff("subagent-results")) return undefined;
    // Deliver whole reports instead of the 500/300-char preview (per-call copy; session file untouched).
    try {
      const messages = event.messages.map(m => expandMessage(m, text => tracker.expand(text)));
      return messages.some((m, i) => m !== event.messages[i]) ? { messages } : undefined;
    } catch (e) {
      logError("subagent-result-guard", "context", e);
      return undefined;
    }
  });
  pi.on("before_agent_start", event => {
    if (event.messageType === "custom") tracker.notification({ ...event.message, role: "custom" });
  });
  pi.on("tool_result", event => {
    if (event.toolName !== "Agent" || event.isError) return;
    const details = event.details as { id?: string } | undefined;
    const id = details?.id;
    if (id) tracker.alias(id, event.input.name);
    // Disclose a model/thinking parameter the agent file outranked (upstream tintinweb/pi-subagents#182).
    const notice = id ? overrideNotice(registryRecord(id)?.invocation) : undefined;
    return notice ? { content: [...event.content, { type: "text" as const, text: notice }] } : undefined;
  });
  pi.on("tool_call", shellGuard((event, ctx, executionCwd) => {
    const input = event.input as { agent_id?: string; verbose?: boolean; wait?: boolean; command?: string; resume?: string };
    if (event.toolName === "Agent" && typeof input.resume === "string") tracker.restarted(input.resume);
    let reason: string | undefined;
    if (event.toolName === "get_subagent_result" && typeof input.agent_id === "string") {
      reason = tracker.fetch(input.agent_id, input.verbose === true, input.wait === true);
    } else if (event.toolName === "bash" && typeof input.command === "string" && readsTaskOutput(input.command, executionCwd)) {
      reason = OUTPUT_HELP;
    }
    if (reason && !isGuardOff("subagent-results")) return { block: true, reason };
    return undefined;
  }, () => !isGuardOff("subagent-results")));
}
