import { afterEach, beforeEach, expect, test } from 'vitest';
import { sha256 } from '../shared/hash.ts';
import { PAGE, refuse, startFakeCloudflare, TOKEN } from './fakeCloudflare.ts';

let cloudflare: Awaited<ReturnType<typeof startFakeCloudflare>>;
beforeEach(async () => {
	cloudflare = await startFakeCloudflare();
});
afterEach(() => cloudflare.stop());

async function install(leaderKey: string, { origin = PAGE, hash = '' } = {}) {
	const response = await cloudflare.installer.dispatchFetch('https://installer.test/install', {
		method: 'POST',
		headers: { origin, authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
		body: JSON.stringify({ leaderKeyHash: hash || (await sha256(leaderKey)) }),
	});
	const body = await response.text();
	return { status: response.status, answer: body ? JSON.parse(body) : undefined };
}

const open = (leaderKey?: string) => cloudflare.group('/group', leaderKey ? { headers: { authorization: `Bearer ${leaderKey}` } } : {});

test('a new account gets an address and a group that only its leader can open', async () => {
	const { status, answer } = await install('first');
	expect(status).toBe(200);
	expect(answer.url).toMatch(/^https:\/\/chored-group\.chored-[0-9a-f]{8}\.workers\.dev$/);
	expect((await open('first')).status).toBe(200);
	expect((await open('wrong')).status).toBe(403);
	expect((await open()).status).toBe(403);
});

test('setting up again keeps the group and replaces the leader key', async () => {
	const first = await install('first');
	const before = await (await open('first')).json();
	expect(await install('second')).toEqual(first);
	expect(await (await open('second')).json()).toEqual(before);
	expect((await open('first')).status).toBe(403);
});

test('an account that already has an address keeps it', async () => {
	cloudflare.account.subdomain = 'smith-family';
	expect((await install('first')).answer).toEqual({ url: 'https://chored-group.smith-family.workers.dev' });
});

test('an address that could not be read is never replaced', async () => {
	cloudflare.account.refusals['GET /accounts/acct/workers/subdomain'] = () => refuse(500, 1, 'Try later');
	expect(await install('first')).toEqual({ status: 502, answer: { problem: { is: 'refused', message: 'Try later (1)' } } });
	expect(cloudflare.account.calls).not.toContain('PUT /accounts/acct/workers/subdomain');
});

test('more than one approved account installs nothing', async () => {
	cloudflare.account.accounts = [{ id: 'acct' }, { id: 'work' }];
	expect((await install('first')).answer).toEqual({ problem: { is: 'accounts', found: 2 } });
	expect(cloudflare.account.calls).toEqual(['GET /accounts']);
});

test('the installer turns away other sites and malformed keys without calling Cloudflare', async () => {
	expect((await install('first', { origin: 'https://elsewhere.test' })).status).toBe(403);
	expect((await install('first', { hash: 'short' })).status).toBe(400);
	expect(cloudflare.account.calls).toEqual([]);
});
