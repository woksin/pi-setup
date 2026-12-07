import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import { shellGuard } from '../lib/shell-invocations.ts';
import { isGuardOff } from '../lib/guards.ts';
import { trainPushDecision } from '../lib/train-guard.ts';
import { prCreateDecision, publicationDecision } from '../lib/candidate-guard.ts';
import { managedPublication, managedShellPublication, managedTrainNotice } from '../lib/train-publication.ts';
import { validateRequest } from '../lib/publish-request.ts';
import { isOrchestrated, orchLog } from '../lib/orchestration.ts';

async function pushDecision(command: string, executionCwd: string) {
  const result = await trainPushDecision(command, executionCwd);
  if (result.reason) return { block: true as const, reason: result.reason };
}

function logDecision(result: { log?: string }) {
  if (result.log) orchLog('trains', 'exception', result.log);
}

async function candidateDecision(command: string, ctx: ExtensionContext, executionCwd: string) {
  const orchestrated = isOrchestrated(process.env, ctx.cwd);
  const result = await prCreateDecision(command, executionCwd, process.env, undefined, orchestrated);
  logDecision(result);
  if (result.block) return { block: true as const, reason: result.block };
}

async function typedCandidate(input: unknown, ctx: ExtensionContext) {
  const orchestrated = isOrchestrated(process.env, ctx.cwd);
  const result = await publicationDecision(input, { cwd: ctx.cwd, env: process.env, orchestrated });
  logDecision(result);
  if (result.block) return { block: true as const, reason: result.block };
}

async function strictShell(command: string, ctx: ExtensionContext, cwd: string) {
  const verdict = await managedShellPublication(command, { cwd, session: ctx.sessionManager?.getSessionId?.() ?? '' });
  if (verdict.kind === 'deny') return managedTrainNotice(verdict.reason);
}

async function typedCall(input: unknown, ctx: ExtensionContext) {
  let request;
  try { request = validateRequest(input); } catch { return isGuardOff('trains') ? undefined : typedCandidate(input, ctx); }
  const managed = await managedPublication(request, { cwd: ctx.cwd, session: ctx.sessionManager?.getSessionId?.() ?? '' });
  if (managed.kind === 'deny') return { block: true as const, reason: managedTrainNotice(managed.reason) };
  if (managed.kind === 'not-managed' && !isGuardOff('trains')) return typedCandidate(input, ctx);
}

async function callHandler(event: { toolName: string; input: unknown }, ctx: ExtensionContext, executionCwd: string) {
  if (event.toolName === 'publish') return typedCall(event.input, ctx);
  if (event.toolName !== 'bash') return;
  const command = (event.input as { command?: unknown })?.command;
  if (typeof command !== 'string') return;
  const strict = await strictShell(command, ctx, executionCwd);
  if (strict) return { block: true as const, reason: strict };
  if (!isGuardOff('trains')) return legacyShell(command, ctx, executionCwd);
}

async function legacyShell(command: string, ctx: ExtensionContext, executionCwd: string) {
  if (command.includes('push')) {
    const blocked = await pushDecision(command, executionCwd);
    if (blocked) return blocked;
  }
  if (/\bgh\b[\s\S]*\bpr\b[\s\S]*\bcreate\b|pi-phase|pi-publish/.test(command)) {
    return candidateDecision(command, ctx, executionCwd);
  }
}

export default function (pi: ExtensionAPI) {
  pi.on('tool_call', shellGuard(callHandler));
  pi.on('user_bash', async (event, ctx) => {
    const reason = await strictShell(event.command, ctx, event.cwd);
    if (reason) return { result: { output: reason, exitCode: 1, cancelled: false, truncated: false } };
  });
}
