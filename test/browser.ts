import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chromium, type Page, type Route } from 'playwright-core';
import { preview } from 'vite';
import { PAGE, startFakeCloudflare, TOKEN } from './fakeCloudflare.ts';

const cloudflare = await startFakeCloudflare();
const site = await preview({ mode: 'test', build: { outDir: 'dist/test' }, preview: { port: Number(new URL(PAGE).port), strictPort: true, host: 'localhost' } });
const browser = await chromium.launch({ channel: 'chrome' });

let addressExists = false;
let approve = true;
let challenge = '';
let log: string[] = [];
const pageProblems: string[] = [];

type Send = (path: string, init: { method: string; headers: Record<string, string>; body?: string }) => ReturnType<typeof cloudflare.group>;

async function passTo(send: Send, route: Route) {
	const request = route.request();
	const body = request.postData();
	const answer = await send(new URL(request.url()).pathname, { method: request.method(), headers: await request.allHeaders(), ...(body ? { body } : {}) });
	await route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: await answer.text() });
}

async function newDevice(): Promise<Page> {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
	await context.route('https://dash.cloudflare.com/**', async (route) => {
		const url = new URL(route.request().url());
		if (url.pathname === '/oauth2/auth') {
			assert.equal(url.searchParams.get('scope'), 'workers-scripts.write');
			challenge = url.searchParams.get('code_challenge') ?? '';
			const answer = new URLSearchParams({ ...(approve ? { code: 'the-code' } : { error: 'access_denied' }), state: url.searchParams.get('state') ?? '' });
			return route.fulfill({ contentType: 'text/html', body: `<a href="${url.searchParams.get('redirect_uri')}?${String(answer).replaceAll('&', '&amp;')}">Answer</a>` });
		}
		const form = new URLSearchParams(route.request().postData() ?? '');
		const headers = { 'access-control-allow-origin': PAGE };
		if (url.pathname === '/oauth2/token') {
			const isOurs = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') === challenge;
			return route.fulfill(isOurs ? { headers, json: { access_token: TOKEN } } : { status: 400, headers, json: { error: 'invalid_grant' } });
		}
		log.push(`cancel ${form.get('token')}`);
		return route.fulfill({ headers, json: {} });
	});
	await context.route('https://cloudflare-dns.com/**', (route) => {
		log.push(addressExists ? 'dns yes' : 'dns no');
		return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: addressExists ? { Answer: [{ data: '192.0.2.1' }] } : { Status: 3 } });
	});
	await context.route('https://installer.test/**', (route) => passTo((path, init) => cloudflare.installer.dispatchFetch(`https://installer.test${path}`, init), route));
	await context.route('https://*.workers.dev/**', (route) => {
		log.push('group');
		return passTo(cloudflare.group, route);
	});
	const page = await context.newPage();
	page.on('pageerror', (error) => pageProblems.push(error.message));
	page.on('console', (message) => message.text().includes('Content Security Policy') && pageProblems.push(message.text()));
	await page.goto(PAGE);
	return page;
}

async function authorize(page: Page) {
	await page.getByRole('button', { name: 'Continue to Cloudflare' }).click();
	await page.getByRole('link', { name: 'Answer' }).click();
}

const isReady = (page: Page) => page.getByRole('heading', { name: 'Your group is ready' }).waitFor({ timeout: 15_000 });
const says = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text }).waitFor({ timeout: 15_000 });

try {
	approve = false;
	const phone = await newDevice();
	await authorize(phone);
	await says(phone, 'nothing was installed');
	assert.deepEqual(cloudflare.account.calls, []);

	approve = true;
	await authorize(phone);
	await phone.getByText('Waiting for your group').waitFor();
	assert.equal(phone.url(), `${PAGE}/`, 'the code leaves the address bar');
	assert.equal(log[0], `cancel ${TOKEN}`, 'the permission is canceled right after the install');
	await phone.waitForTimeout(2500);
	assert.ok(log.filter((entry) => entry === 'dns no').length >= 2, 'the page keeps checking for the address');

	await phone.reload();
	await phone.getByText('Waiting for your group').waitFor();
	assert.ok(!log.includes('group'), 'the group is left alone until its address exists');
	addressExists = true;
	await isReady(phone);

	log = [];
	await phone.reload();
	await isReady(phone);
	assert.ok(!log.includes('dns yes'), 'a group that was reached before opens directly');

	const tablet = await newDevice();
	await authorize(tablet);
	await isReady(tablet);
	await phone.reload();
	await says(phone, 'set up this group again');

	const stranger = await newDevice();
	await stranger.goto(`${PAGE}/?code=stolen&state=made-up`);
	await says(stranger, 'start in this window');

	assert.deepEqual(pageProblems, []);
	if (process.env.SHOTS) {
		await stranger.goto(PAGE);
		await stranger.screenshot({ path: `${process.env.SHOTS}/explain.png`, fullPage: true });
		await tablet.screenshot({ path: `${process.env.SHOTS}/group.png` });
	}
	console.log('The browser test passed.');
} finally {
	await browser.close();
	await site.close();
	await cloudflare.stop();
}
