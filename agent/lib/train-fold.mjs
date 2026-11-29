import { HELP } from './pi-train.mjs';
import { TrainError, defaultBranch } from './train-gh.mjs';
import { loadManifest, manifestRecorder, withManifestLock } from './train-manifest.mjs';
import { checkItem, resolveItem, selectTrain } from './train-resolve.mjs';
import { fetchHead, mergeHead } from './train-merge.mjs';
import { closePR, cancelRuns, copyNotes } from './train-effects.mjs';

async function recordAlreadyMerged(operation) {
  const { manifest, resolved, record } = operation;
  const known = manifest.items.find(item => item.pr === resolved.pr.number);
  if (known) known.kind = 'in-main';
  else manifest.items.push({ branch: resolved.branch, pr: resolved.pr.number, sha: resolved.sha, kind: 'in-main' });
  await record.save('in-main', resolved.branch);
  throw new TrainError('PR is already merged (in-main)');
}

async function checkShippedPR(api, manifest) {
  if (!manifest.pr) throw new TrainError('shipped train has no recorded PR; start a new train');
  const { state } = await api.json(manifest.repo, ['pr', 'view', String(manifest.pr), '--json', 'state']);
  if (state === 'OPEN') return;
  const pr = `train PR #${manifest.pr}`;
  if (state === 'MERGED') throw new TrainError(`${pr} is already merged; run pi-train sync-base on an open train or start a new train`);
  if (state === 'CLOSED') throw new TrainError(`${pr} is closed; start a new train`);
  throw new TrainError(`could not verify that ${pr} is open`);
}

async function checkFoldState(api, manifest, planned) {
  if (manifest?.state === 'open') return;
  if (planned || manifest?.state !== 'shipped') throw new TrainError('train is not open');
  await checkShippedPR(api, manifest);
}

async function prepareOperation(ctx, api, request, selected) {
  const { options, repo, args, planned } = request;
  const manifest = await loadManifest(selected.path, selected.manifest.train);
  await checkFoldState(api, manifest, planned);
  const branch = args[0] ?? (await api.git(ctx.cwd, ['branch', '--show-current'])).stdout.trim();
  if (!branch) throw new TrainError(HELP, 2);
  const resolved = await resolveItem(api, manifest, branch);
  const defaultRef = await defaultBranch(api, repo);
  await checkItem(api, manifest, resolved, { defaultRef, allowForeign: options.allowForeign });
  if (planned && !resolved.pr) throw new TrainError('planned requires a PR', 2);
  const record = { ...manifestRecorder(ctx, options, selected.path, manifest), manual: text => ctx.out(`manual: ${text}`) };
  return { manifest, resolved, defaultRef, record, planned, report: text => ctx.out(text) };
}

export async function foldTrain(ctx, api, request) {
  const { options, repo, args, planned } = request;
  // A shipped train is only folded into when named explicitly, so implicit selection keeps picking the one open train.
  const states = !planned && options.train ? ['open', 'shipped'] : ['open'];
  const selected = await selectTrain(ctx, repo, planned ? args[1] : options.train, states);
  const perform = async () => {
    const operation = await prepareOperation(ctx, api, request, selected);
    if (operation.resolved.pr?.state === 'MERGED') await recordAlreadyMerged(operation);
    await applyFold(ctx, api, options, operation);
    const { manifest } = operation;
    if (!options.dryRun && manifest.state === 'shipped') ctx.out(`run pi-train ship to update PR #${manifest.pr}`);
  };
  if (options.dryRun) await perform();
  else await withManifestLock(selected.path, perform);
}

async function forwardDelivery(api, manifest, item, resolved) {
  if (item.pr !== null || resolved.pr) return false;
  return (await api.git(manifest.worktree, ['merge-base', '--is-ancestor', item.sha, resolved.sha], { allowFailure: true })).status === 0;
}

async function checkPriorHead(ctx, api, operation, item) {
  const { manifest, resolved } = operation;
  if (!item || !resolved.sha) return;
  if (item.sha === resolved.sha) return;
  if (item.kind !== 'planned') {
    if (await forwardDelivery(api, manifest, item, resolved)) return;
    throw new TrainError('folded branch head moved');
  }
  ctx.err(`warning: planned head moved for ${resolved.branch}`);
}

function updateItem(operation, item, options) {
  const { resolved, planned, record } = operation;
  if (options.eta !== undefined) item.eta = options.eta;
  item.sha = resolved.sha;
  item.kind = planned ? 'planned' : 'folded';
  if (planned) item.planned ??= { at: record.now() };
  else item.mergedAt ??= record.now();
}

function foldedHeadMoved(item, resolved) {
  return item?.kind === 'folded' && item.sha !== resolved.sha;
}

async function mergeItem(api, options, operation, item) {
  const { manifest, resolved } = operation;
  resolved.sha = await fetchHead(api, manifest, resolved, options.dryRun, operation.report);
  if (foldedHeadMoved(item, resolved) && !await forwardDelivery(api, manifest, item, resolved)) {
    throw new TrainError('folded branch head moved');
  }
  const name = resolved.pr ? `#${resolved.pr.number}` : resolved.branch;
  const message = `Fold ${name} (${resolved.branch}) into ${manifest.train}`;
  const merge = await mergeHead(api, manifest, { sha: resolved.sha, message }, options.dryRun);
  manifest.head = merge.head;
}

function createItem(operation) {
  const { manifest, resolved } = operation;
  const item = { branch: resolved.branch, pr: resolved.pr?.number ?? null, cancelledRuns: [] };
  manifest.items.push(item);
  return item;
}

async function finishItem(api, operation, item) {
  const { manifest, resolved, record } = operation;
  if (resolved.pr) {
    await closePR(api, operation, item);
  }
  await cancelRuns(api, operation, item);
  copyNotes(manifest, item, resolved.pr);
  await record.save('notes', resolved.branch);
}

async function applyFold(ctx, api, options, operation) {
  const { manifest, resolved, record, planned } = operation;
  const prior = manifest.items.find(entry => entry.branch === resolved.branch);
  if (prior?.kind === 'folded' && planned) throw new TrainError('item is already folded');
  await checkPriorHead(ctx, api, operation, prior);
  if (!planned) await mergeItem(api, options, operation, prior);
  const item = prior ?? createItem(operation);
  updateItem(operation, item, options);
  await record.save(planned ? 'planned' : 'merge', resolved.branch);
  await finishItem(api, operation, item);
  const prefix = options.dryRun ? 'would ' : '';
  const verb = planned ? 'plan' : 'fold';
  ctx.out(`${prefix}${verb} ${resolved.branch} into ${manifest.train}`);
}
