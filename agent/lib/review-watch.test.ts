import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { main } from './review-watch.mjs';

type Pull = { repo?: string; number?: number; association?: string; title?: string; reviewers?: string[]; events?: object[]; fails?: boolean };
const asked = (id: number, login = 'me') => ({ id, event: 'review_requested', created_at: `2026-12-0${id}T10:00:00Z`, actor: { login: 'colleague' }, requested_reviewer: { login } });
const teamAsked = (id: number) => ({ id, event: 'review_requested', created_at: '2026-12-01T10:00:00Z', actor: { login: 'colleague' }, requested_team: { slug: 'core' } });

function github(pulls: Pull[]) {
	const all = pulls.map(p => ({ repo: 'example/app', number: 1, association: 'MEMBER', title: 'Add a thing', reviewers: ['me'], events: [asked(1)], ...p }));
	return async (args: string[]) => {
		const path = args.at(-1)!;
		if (args.includes('search/issues')) {
			assert.ok(args.some(a => a.includes('user-review-requested:@me')), 'searches named requests only');
			return { items: all.map(p => ({ repository_url: `https://api.github.com/repos/${p.repo}`, number: p.number, title: p.title, author_association: p.association, user: { login: 'colleague' } })) };
		}
		if (path === 'user') return { login: 'me' };
		const pull = all.find(p => path.startsWith(`repos/${p.repo}/pulls/${p.number}`) || path.startsWith(`repos/${p.repo}/issues/${p.number}/`))!;
		if (pull.fails) throw new Error('HTTP 502');
		if (path.includes('/timeline')) return [[], pull.events];
		return { head: { sha: 'abc123' }, requested_reviewers: pull.reviewers.map(login => ({ login })) };
	};
}

function setup(t: TestContext) {
	const dir = mkdtempSync(join(tmpdir(), 'review-watch-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	return async (pulls: Pull[], args = ['--allow', 'example/*'], out?: (text: string) => void) => {
		const seen = { code: 0, out: '', err: '' };
		seen.code = await main(args, { api: github(pulls), env: { PI_CODING_AGENT_DIR: dir }, out: out ?? ((text: string) => { seen.out += text; }), err: (text: string) => { seen.err += text; } });
		return seen;
	};
}

test('a named request is reported once, with what a review needs, also across restarts', async t => {
	const run = setup(t);
	const first = await run([{}]);
	assert.equal(first.code, 0);
	assert.match(first.out, /example\/app#1 \| head abc123 \| author colleague \(MEMBER\)/);
	const again = await run([{}]);
	assert.deepEqual([again.code, again.out], [1, '']);
});

test('two sessions that check at the same time do not both get the request', async t => {
	const run = setup(t);
	const codes = (await Promise.all([run([{}]), run([{}])])).map(r => r.code).sort();
	assert.deepEqual(codes, [0, 1]);
});

test('a new request after an earlier one is reported again', async t => {
	const run = setup(t);
	await run([{}]);
	assert.equal((await run([{ events: [asked(1), asked(2)] }])).code, 0);
});

test('a team request next to an old named one does not count as a new request', async t => {
	const run = setup(t);
	await run([{}]);
	assert.equal((await run([{ events: [asked(1), teamAsked(2), asked(3, 'someone-else')] }])).code, 1);
	assert.equal((await run([{ number: 2, reviewers: [], events: [teamAsked(4)] }])).code, 1);
});

test('repositories outside the allow list are ignored, and an allow list is required', async t => {
	const run = setup(t);
	assert.equal((await run([{ repo: 'example-evil/app' }, { repo: 'other/app' }])).code, 1);
	assert.equal((await run([{ repo: 'Other/App' }], ['--allow', 'other/app'])).code, 0);
	assert.equal((await run([{}], [])).code, 2);
	assert.equal((await run([{}], ['--allow', '*'])).code, 2);
});

test('an outsider is marked, and a title cannot add lines', async t => {
	const run = setup(t);
	const { out } = await run([{ association: 'CONTRIBUTOR', title: 'Nice\nother/repo#9 | head \u202efff' }]);
	assert.match(out, /OUTSIDER: read only/);
	assert.equal(out.trimEnd().split('\n').length, 2);
	assert.doesNotMatch(out, /\u202e/);
});

test('--list shows open requests that were reported before and records nothing', async t => {
	const run = setup(t);
	const list = ['--allow', 'example/*', '--list'];
	assert.equal((await run([{}], list)).code, 0);
	assert.equal((await run([{}])).code, 0);
	assert.equal((await run([{}], list)).code, 0);
});

test('a failed read is an error, never "no request", and does not hide other requests', async t => {
	const run = setup(t);
	assert.equal((await run([{ fails: true }])).code, 2);
	const mixed = await run([{ fails: true }, { number: 2 }]);
	assert.deepEqual([mixed.code, /#2/.test(mixed.out), /#1: HTTP 502/.test(mixed.err)], [0, true, true]);
	assert.equal((await run([{}])).code, 0);
});

test('a request that could not be printed is reported by the next check', async t => {
	const run = setup(t);
	assert.equal((await run([{}], undefined, () => { throw new Error('closed'); })).code, 2);
	assert.equal((await run([{}])).code, 0);
});
