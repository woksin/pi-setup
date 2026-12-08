import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { compilePathPattern, selectGatePolicy, validatePathPolicies } from './train-gate-policy.mjs';
import { client, realContext, TrainError } from './train-gh.mjs';

const docs = { id: 'docs', paths: ['docs/**'], components: [{ id: 'docs-lint', kind: 'test', label: 'tier1 docs' }] };
const tooling = { ...docs, id: 'tooling', paths: ['tools/**'] };
const full = [{ id: 'full', kind: 'test', label: 'tier1 full' }];
const repo = 'acme/widget';
const baseSha = 'b'.repeat(40);
const manifest = { repo, head: 'a'.repeat(40), base: { ref: 'origin/main', sha: 'c'.repeat(40) }, worktree: '/train' };
const configFor = (policies = [docs], repoWide = false) => ({
  gatePathPolicies: { 'Acme/Widget': policies },
  ...(repoWide ? { gateComponents: { 'ACME/Widget': full } } : {}),
});

for (const [glob, matches, misses] of [
  ['docs/**', ['docs/a.md', 'docs/x/y.md'], ['docs', 'docsx/a', 'src/docs/a', 'Docs/a.md']],
  ['**/*.md', ['README.md', 'a/b/c.md'], ['README.md.bak']],
  ['a/**/b.md', ['a/b.md', 'a/.nested/x/b.md'], ['b.md', 'a/b.md/file']],
  ['docs/*', ['docs/a.md', 'docs/.gitkeep'], ['docs/x/y.md']],
  ['f?.md', ['fa.md'], ['f.md', 'faa.md', 'f/.md']],
  ['a+b/(x).md', ['a+b/(x).md'], ['aab/x.md', 'a+b/(x)Xmd']],
] as const) {
  test(`path allowlist matches ${glob} against whole, case-sensitive paths`, () => {
    const compiled = compilePathPattern(glob);
    for (const path of matches) assert.ok(compiled.test(path), path);
    for (const path of misses) assert.ok(!compiled.test(path), path);
  });
}

test('path allowlists reject unsupported, non-relative and catch-all patterns', () => {
  for (const pattern of [null, 1, '', '/docs', 'docs/', 'docs\\x', 'docs\0x', 'docs\nx', 'docs\x7fx', 'docs//x',
    './docs', 'docs/../x', 'docs/[x]', 'docs/{x,y}', 'docs/!x', 'docs/a**', 'docs/**a', '*', '**', '**/*', '?/*']) {
    assert.throws(() => compilePathPattern(pattern), TrainError, JSON.stringify(pattern));
  }
});

for (const [reason, gatePathPolicies] of [
  ['non-object map', 'docs'],
  ['null map', null],
  ['array map', []],
  ['empty repository policy list', { [repo]: [] }],
  ['non-object policy', { [repo]: [null] }],
  ['missing id', { [repo]: [{ paths: docs.paths, components: docs.components }] }],
  ['blank id', { [repo]: [{ ...docs, id: ' ' }] }],
  ['id with newline or markdown', { [repo]: [{ ...docs, id: 'docs\n**ok**' }] }],
  ['duplicate id', { [repo]: [docs, { ...tooling, id: docs.id }] }],
  ['empty paths', { [repo]: [{ ...docs, paths: [] }] }],
  ['unknown key', { [repo]: [{ ...docs, path: docs.paths }] }],
  ['integration component', { [repo]: [{ ...docs, components: [{ ...docs.components[0], kind: 'integration' }] }] }],
  ['duplicate pattern across policies', { [repo]: [docs, { ...tooling, paths: docs.paths }] }],
  ['duplicate repository key ignoring case', { [repo]: [docs], 'ACME/Widget': [docs] }],
] as const) {
  test(`malformed path policy configuration refuses ${reason}`, () => {
    assert.throws(() => validatePathPolicies({ gatePathPolicies }), TrainError);
  });
}

const success = (stdout = '') => ({ status: 0, stdout });
const failure = (status: number) => ({ status, stdout: '' });
const listed = (...paths: string[]) => paths.map(path => `${path}\0`).join('');

function gitFixture(diff = '', results = {}) {
  const calls: unknown[][] = [];
  const replies = { 'rev-parse': success(`${baseSha}\n`), 'merge-base': success(), diff: success(diff), ...results };
  const api = { git: async (cwd: string, args: string[], flags: unknown) => {
    calls.push([cwd, args, flags]);
    return replies[args[0] as keyof typeof replies];
  } };
  return { api, calls };
}

test('all paths inside one policy select its components using the exact verified base and candidate', async () => {
  const { api, calls } = gitFixture(listed('docs/a.md', 'docs/nested/b.md'));
  assert.deepEqual(await selectGatePolicy(api, manifest, configFor([docs], true)), { source: 'path policy docs', components: docs.components });
  assert.deepEqual(calls, [
    [manifest.worktree, ['rev-parse', '--verify', 'refs/remotes/origin/main^{commit}'], { allowFailure: true }],
    [manifest.worktree, ['merge-base', '--is-ancestor', baseSha, manifest.head], { allowFailure: true }],
    [manifest.worktree, ['diff', '--name-only', '--no-renames', '--no-relative', '--ignore-submodules=none', '-z', baseSha, manifest.head, '--'], { allowFailure: true }],
  ]);
});

for (const [name, diff] of [
  ['paths inside and outside a policy', listed('docs/a.md', 'src/b.js')],
  ['paths across two policies', listed('docs/a.md', 'tools/b.js')],
  ['an empty diff', ''],
]) {
  test(`${name} require repository-wide components or block without them`, async () => {
    const { api } = gitFixture(diff);
    const result = await selectGatePolicy(api, manifest, configFor([docs, tooling], true));
    assert.match(result.source, /^repository-wide \(/);
    assert.deepEqual(result.components, full);
    await assert.rejects(selectGatePolicy(api, manifest, configFor([docs, tooling])), {
      code: 1, message: /--allow-unconfigured-gate does not apply when path policies are configured/,
    });
  });
}

test('a path matching multiple policies blocks even with a repository-wide fallback', async () => {
  const markdown = { ...docs, id: 'markdown', paths: ['**/*.md'] };
  // An earlier out-of-scope path must not mask a later ambiguity.
  const { api } = gitFixture(listed('src/outside.js', 'docs/a.md'));
  await assert.rejects(selectGatePolicy(api, manifest, configFor([docs, markdown], true)), {
    code: 1, message: /docs\/a\.md.*docs, markdown/,
  });
});

for (const [name, results, code, callCount] of [
  ['cannot resolve the base', { 'rev-parse': failure(128) }, 2, 1],
  ['base is not a commit SHA', { 'rev-parse': success('origin/main\n') }, 2, 1],
  ['base is behind', { 'merge-base': failure(1) }, 1, 2],
  ['cannot verify ancestry', { 'merge-base': failure(128) }, 2, 2],
  ['diff is unavailable', { diff: failure(128) }, 2, 3],
  ['diff has an empty path', { diff: success(listed('docs/a.md', '')) }, 2, 3],
  ['diff has an absolute path', { diff: success(listed('/docs/a.md')) }, 2, 3],
  ['diff is missing the final NUL', { diff: success('docs/a.md') }, 2, 3],
  ['diff may have lost non-UTF-8 path bytes', { diff: success(listed('docs/\uFFFD.md')) }, 2, 3],
] as const) {
  test(`path policy blocks when ${name}, even with a fallback`, async () => {
    const { api, calls } = gitFixture(listed('docs/a.md'), results);
    await assert.rejects(selectGatePolicy(api, manifest, configFor([docs], true)), { code });
    assert.equal(calls.length, callCount);
  });
}

test('no path policies for the repository leave selection to the legacy gate without git calls', async () => {
  const { api, calls } = gitFixture();
  assert.equal(await selectGatePolicy(api, manifest, {}), undefined);
  assert.equal(await selectGatePolicy(api, manifest, { gatePathPolicies: { 'other/repo': [docs] } }), undefined);
  assert.deepEqual(calls, []);
});

test('a malformed policy for any repository blocks selection without git calls', async () => {
  const { api, calls } = gitFixture();
  const config = { gatePathPolicies: { [repo]: [docs], 'other/repo': [] }, gateComponents: { [repo]: full } };
  await assert.rejects(selectGatePolicy(api, manifest, config), TrainError);
  assert.deepEqual(calls, []);
});

for (const [from, to] of [['docs', 'src'], ['src', 'docs'], ['docs', 'docs']]) {
  test(`real git with diff.renames=copies counts both paths of a move ${from} to ${to}`, async t => {
    const worktree = await mkdtemp(join(tmpdir(), 'train-path-policy-'));
    t.after(() => rm(worktree, { recursive: true, force: true }));
    const api = client({ ...realContext(), cwd: worktree, env: { ...process.env, HOME: worktree, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } }, {});
    const git = async (...args: string[]) => (await api.git(worktree, args)).stdout.trim();
    const commit = (message: string) => git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', message);
    await git('init');
    await git('config', 'diff.renames', 'copies');
    await mkdir(join(worktree, 'docs')); await mkdir(join(worktree, 'src'));
    await writeFile(join(worktree, from, 'a.md'), '# Example\n');
    await git('add', '.'); await commit('base');
    await git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    await git('mv', `${from}/a.md`, `${to}/b.md`); await commit('move');
    const candidate = { ...manifest, worktree, head: await git('rev-parse', 'HEAD') };
    const selected = await selectGatePolicy(api, candidate, configFor([docs], true));
    assert.deepEqual(selected.components, from === to ? docs.components : full);
  });
}
