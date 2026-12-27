import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium, type Page, type Route } from 'playwright-core';
import { preview } from 'vite';
import { PAGE, startFakeCloudflare, TOKEN } from './fakeCloudflare.ts';

const cloudflare = await startFakeCloudflare();
const site = await preview({ mode: 'test', build: { outDir: 'dist/test' }, preview: { port: Number(new URL(PAGE).port), strictPort: true, host: 'localhost' } });
const browser = await chromium.launch({ channel: 'chrome' });

/** What the group says it can do, when the test pretends that it is an older one. */
let pretendAbility: number | undefined;
const aged = (text: string) => (pretendAbility ? text.replace(/"ability":\d+/, `"ability":${pretendAbility}`).replace(/"push":(null|"[^"]*"),/, '').replace('"hasTeamwork":true,', '').replace('"canSignOut":true,', '').replace('"hasEqualTeams":true,', '').replace('"guardsPins":true,', '').replace('"picksFace":true,', '') : text);
let addressExists = false;
let approve = true;
let challenge = '';
let log: string[] = [];
const pageProblems: string[] = [];

type Send = (path: string, init: { method: string; headers: Record<string, string>; body?: string }) => ReturnType<typeof cloudflare.group>;

async function passTo(send: Send, route: Route) {
	const request = route.request();
	const body = request.postData();
	const { pathname, search } = new URL(request.url());
	const answer = await send(pathname + search, { method: request.method(), headers: await request.allHeaders(), ...(body ? { body } : {}) });
	const bytes = Buffer.from(await answer.arrayBuffer());
	const isJson = answer.headers.get('content-type')?.includes('json');
	await route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: isJson ? aged(bytes.toString()) : bytes });
}

/** Chrome gives a window without a profile no real address for notifications, so this stands in for that part. */
function fakeSubscriptions() {
	const SAVED = 'test.push';
	const show = (saved: string | null) => {
		if (!saved) return null;
		const { endpoint, ...keys } = JSON.parse(saved);
		return { endpoint, toJSON: () => ({ endpoint, keys }), unsubscribe: async () => localStorage.removeItem(SAVED) } as unknown as PushSubscription;
	};
	PushManager.prototype.getSubscription = async () => show(localStorage.getItem(SAVED));
	PushManager.prototype.subscribe = async (options) => {
		localStorage.setItem(SAVED, JSON.stringify(await (window as any).subscribeForTest(options?.applicationServerKey)));
		return show(localStorage.getItem(SAVED)) as PushSubscription;
	};
}

/** Hands a message to a page's worker, as the browser does, and returns what the person then sees. */
async function deliver(page: Page, data: string) {
	const devtools = await page.context().newCDPSession(page);
	const registration = new Promise<string>((found) => devtools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => registrations[0] && found(registrations[0].registrationId)));
	await devtools.send('ServiceWorker.enable');
	await devtools.send('ServiceWorker.deliverPushMessage', { origin: PAGE, registrationId: await registration, data });
	return page.evaluate(async () => {
		const registration = await navigator.serviceWorker.ready;
		for (let tries = 0; tries < 50; tries++) {
			const notifications = await registration.getNotifications();
			if (notifications.length > 0) return notifications.map(({ title, body }) => ({ title, body }));
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		return [];
	});
}

async function newDevice(link = PAGE): Promise<Page> {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write', 'notifications'] });
	await context.exposeFunction('subscribeForTest', (key: string) => cloudflare.push.subscribe(key));
	await context.addInitScript(fakeSubscriptions);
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
	await context.route('https://installer.test/**', (route) => {
		pretendAbility = undefined;
		return passTo((path, init) => cloudflare.installer.dispatchFetch(`https://installer.test${path}`, init), route);
	});
	await context.route('https://*.workers.dev/**', (route) => {
		log.push('group');
		return passTo(cloudflare.group, route);
	});
	await context.routeWebSocket('wss://*.workers.dev/**', async (route) => {
		const { webSocket } = await cloudflare.group('/live', { headers: { upgrade: 'websocket', 'sec-websocket-protocol': route.protocols().join(', ') } });
		if (!webSocket) return route.close();
		route.onMessage((message) => webSocket.send(String(message)));
		webSocket.addEventListener('message', ({ data }) => route.send(aged(String(data))));
		webSocket.addEventListener('close', () => void route.close());
		webSocket.accept();
	});
	const page = await context.newPage();
	page.on('pageerror', (error) => pageProblems.push(error.message));
	page.on('console', (message) => message.text().includes('Content Security Policy') && pageProblems.push(message.text()));
	await page.goto(link);
	return page;
}

async function authorize(page: Page) {
	await page.getByRole('button', { name: 'Continue to Cloudflare' }).click();
	await page.getByRole('link', { name: 'Answer' }).click();
}

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const titled = (page: Page, name: string) => page.getByRole('heading', { name }).waitFor({ timeout: 15_000 });
const says = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text }).waitFor({ timeout: 15_000 });
const shot = async (page: Page, name: string) => process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }));

/** Copies the link in the open invite, and closes it. */
async function copyInvite(page: Page): Promise<string> {
	await press(page, 'Copy the link');
	await page.getByRole('button', { name: 'Copied' }).waitFor();
	const link = await page.evaluate(() => navigator.clipboard.readText());
	await press(page, 'Close');
	return link;
}

try {
	approve = false;
	const laptop = await newDevice();
	await shot(laptop, 'explain');
	await authorize(laptop);
	await says(laptop, 'nothing was installed');
	assert.deepEqual(cloudflare.account.calls, []);

	approve = true;
	await authorize(laptop);
	await laptop.getByText('Waiting for your group').waitFor();
	assert.equal(laptop.url(), `${PAGE}/`, 'the code leaves the address bar');
	assert.equal(log[0], `cancel ${TOKEN}`, 'the permission is canceled right after the install');
	await laptop.waitForTimeout(2500);
	assert.ok(log.filter((entry) => entry === 'dns no').length >= 2, 'the page keeps checking for the address');

	await laptop.reload();
	await laptop.getByText('Waiting for your group').waitFor();
	assert.ok(!log.includes('group'), 'the group is left alone until its address exists');
	addressExists = true;
	await titled(laptop, 'Your group is installed');
	await laptop.getByLabel('First name or nickname').fill('Dad');
	await press(laptop, 'Food and drink');
	await laptop.locator('.emoji').getByRole('button', { name: '🥦' }).waitFor();
	await shot(laptop, 'category');
	await laptop.getByLabel('Search, or type any emoji').fill('wizards');
	await laptop.getByText('Matches', { exact: true }).waitFor();
	assert.equal(await laptop.locator('.emoji button').first().textContent(), '🧙', 'the best match is first');
	await press(laptop, '🧙');
	await laptop.getByLabel('Color 3').check({ force: true });
	await shot(laptop, 'claim');
	await press(laptop, 'Start');
	await titled(laptop, 'Hi, Dad');

	log = [];
	await laptop.reload();
	await titled(laptop, 'Hi, Dad');
	assert.ok(!log.includes('dns yes'), 'a group that was reached before opens directly');

	await press(laptop, 'Group');
	await press(laptop, 'Add a person');
	await laptop.getByLabel('First name or nickname').fill('Sam');
	const photo = await laptop.evaluate(async () => {
		const canvas = document.createElement('canvas');
		canvas.width = 900;
		canvas.height = 600;
		const context = canvas.getContext('2d');
		if (context) context.fillStyle = 'seagreen';
		context?.fillRect(0, 0, 900, 600);
		return canvas.toDataURL('image/png').split(',')[1] ?? '';
	});
	const pickPhoto = (page: Page, name: string, data: string) => page.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
	// This starts well before the click, because the browser takes a moment to report choosers.
	const chooser = laptop.waitForEvent('filechooser');
	await laptop.evaluate(() => document.fonts.ready.then(() => undefined));
	const button = await laptop.getByText('Use a photo').boundingBox();
	assert.ok(button);
	const middle = [button.x + button.width / 2, button.y + button.height / 2] as const;
	assert.equal(await laptop.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute('type'), middle), 'file', 'a tap on the button lands on the file input');
	await laptop.mouse.click(...middle);
	await chooser;
	await pickPhoto(laptop, 'broken.png', 'AAAA');
	await says(laptop, "can't open that file");
	await pickPhoto(laptop, 'sam.png', photo);
	const isLoaded = (page: Page) => page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.face img')].some((image) => image.naturalWidth === 256));
	await isLoaded(laptop);
	await shot(laptop, 'person');
	await laptop.getByRole('dialog').getByRole('button', { name: 'Add a person' }).click();
	const row = (name: string) => laptop.getByRole('button', { name: new RegExp(`^${name}`) }).click();
	await row('Sam');
	await titled(laptop, 'Sam');
	await shot(laptop, 'sam');
	await press(laptop, 'Invite Sam');
	await laptop.getByRole('img', { name: 'A code to scan' }).waitFor();
	await shot(laptop, 'invite');
	const samsLink = await copyInvite(laptop);

	const phone = await newDevice(samsLink);
	await titled(phone, 'Are you Sam?');
	await isLoaded(phone);
	await shot(phone, 'join');
	await press(phone, "Yes, I'm Sam");
	await titled(phone, 'Hi, Sam');
	assert.equal(phone.url(), `${PAGE}/`, 'the invite leaves the address bar');
	assert.equal(await phone.getByRole('button', { name: 'Group' }).count(), 0);

	const late = await newDevice(samsLink);
	await titled(late, "This invite doesn't work anymore");

	await press(laptop, 'Back');
	await titled(laptop, 'People');
	await row('Devices');
	await press(laptop, 'Add a shared device');
	const tablet = await newDevice(await copyInvite(laptop));
	await press(tablet, 'Share this device');
	await titled(tablet, "Who's here?");
	await shot(tablet, 'faces');
	await press(tablet, 'Dad');
	await says(tablet, 'Leaders need a PIN here');

	await laptop.goBack();
	await titled(laptop, 'People');
	await row('Sam');
	await press(laptop, 'Set a PIN');
	await titled(laptop, 'Choose your own PIN first');
	await shot(laptop, 'ownPinFirst');
	await laptop.getByLabel('New 4-digit PIN').pressSequentially('8642');
	await titled(laptop, 'PIN for Sam');
	await shot(laptop, 'pinForSam');
	await press(laptop, 'Close');
	await press(laptop, 'Back');
	await row('Dad');
	await press(laptop, 'Change the PIN');
	await laptop.getByLabel('Your PIN now').pressSequentially('0000');
	await laptop.getByLabel('New 4-digit PIN').pressSequentially('2468');
	await press(laptop, 'Save');
	await says(laptop, "That's not the PIN");
	await laptop.getByText('Forgot yours? Open chored.app in a private window').waitFor();
	assert.deepEqual([await laptop.getByLabel('Your PIN now').inputValue(), await laptop.getByLabel('New 4-digit PIN').inputValue()], ['', '2468'], 'only the wrong PIN has to be typed again');
	await shot(laptop, 'pinWrong');
	await laptop.keyboard.type('8642');
	await press(laptop, 'Save');
	await laptop.getByRole('dialog').waitFor({ state: 'detached' });
	await press(tablet, 'Dad');
	await tablet.getByLabel('Your PIN').pressSequentially('1111');
	await says(tablet, "That's not the PIN");
	await tablet.getByLabel('Your PIN').pressSequentially('2468');
	await titled(tablet, 'Hi, Dad');
	await press(tablet, 'Sign out');
	await press(tablet, 'Sam');
	await titled(tablet, 'Hi, Sam');


	await press(laptop, 'Board');
	await titled(laptop, 'All clear!');
	await shot(laptop, 'empty');
	await press(laptop, 'Add a task');
	await laptop.getByLabel('Task', { exact: true }).fill('Dishes');
	await laptop.getByRole('button', { name: 'Change the picture' }).getByText('🍽️').waitFor();
	await laptop.getByRole('spinbutton', { name: 'Reward' }).fill('8');
	await laptop.getByText('More options').click();
	await laptop.getByLabel('Note').fill('The pans too');
	await shot(laptop, 'task');
	await press(laptop, 'Add');
	await laptop.getByRole('dialog').waitFor({ state: 'detached' });
	const dishes = (page: Page) => page.getByRole('listitem').filter({ hasText: 'Dishes' });

	// Nothing below reloads a page, so every step also proves that the others hear about it.
	await Promise.all([phone, tablet].map((page) => dishes(page).getByRole('button', { name: 'Claim' }).waitFor()));
	await dishes(phone).getByRole('button', { name: 'Claim' }).click();
	await dishes(laptop).getByText('Sam is on it').waitFor();
	await dishes(phone).getByRole('button', { name: 'Done' }).click();
	await phone.getByText('8 more on the way').waitFor();
	await dishes(laptop).getByRole('button', { name: 'Send back' }).click();
	await laptop.getByLabel("What's left to do?").fill('Dry them');
	await laptop.getByRole('dialog').getByRole('button', { name: 'Send back' }).click();
	await dishes(phone).getByText('Not finished yet: Dry them').waitFor();
	await dishes(phone).getByRole('button', { name: 'Done' }).click();
	await press(phone, 'Suggest a task');
	await phone.getByLabel('Task', { exact: true }).fill('Wash the car');
	await phone.getByRole('dialog').getByRole('button', { name: 'Suggest a task' }).click();
	await laptop.getByText("Sam's idea").waitFor();
	await shot(laptop, 'board');
	await shot(phone, 'member');
	await dishes(laptop).getByRole('button', { name: 'Approve' }).click();
	await phone.getByRole('status').filter({ hasText: 'You got 8 coins!' }).waitFor();
	assert.equal(await phone.locator('.party div > span').count(), 8, 'as many coins fall as were earned');
	await shot(phone, 'party');
	await phone.getByText('8 coins', { exact: true }).waitFor();
	await dishes(phone).waitFor({ state: 'detached' });

	await press(laptop, 'Add a task');
	await shot(laptop, 'again');
	await laptop.getByLabel('Task', { exact: true }).fill('dish');
	await press(laptop, 'Dishes');
	assert.equal(await laptop.getByRole('spinbutton', { name: 'Reward' }).inputValue(), '8', 'an earlier task brings back its latest reward');
	assert.equal(await laptop.getByLabel('Note').inputValue(), 'The pans too', 'and its note');
	await laptop.getByLabel('Task', { exact: true }).fill('Feed the cat');
	assert.equal(await laptop.getByRole('spinbutton', { name: 'Reward' }).inputValue(), '5');
	await laptop.getByRole('combobox', { name: /^Repeat/ }).click();
	await shot(laptop, 'menu');
	await laptop.getByRole('option', { name: 'Every day' }).click();
	await laptop.getByLabel('Shows up at').waitFor();
	await laptop.getByRole('option').first().waitFor({ state: 'hidden' });
	await laptop.getByLabel('Shows up at').fill('00:00');
	await shot(laptop, 'repeat');
	await press(laptop, 'Add');
	await laptop.getByRole('dialog').waitFor({ state: 'detached' });
	await phone.getByRole('listitem').filter({ hasText: 'Feed the cat' }).getByRole('button', { name: 'Claim' }).waitFor();
	assert.equal(await laptop.getByRole('heading', { name: 'Coming up' }).count(), 0, 'a repeating task that is on the board already is not coming up');

	await press(laptop, 'Store');
	await press(laptop, 'Add an item');
	await laptop.getByLabel('Item', { exact: true }).fill('Pick the movie');
	await laptop.getByLabel('Price').fill('6');
	await laptop.getByText('More options').click();
	await laptop.getByLabel('How many each person can buy').fill('2');
	await shot(laptop, 'item');
	await press(laptop, 'Add');
	await press(phone, 'Store');
	const movie = (page: Page) => page.getByRole('listitem').filter({ hasText: 'Pick the movie' });
	await movie(phone).getByRole('button', { name: 'Buy Pick the movie for 6 coins' }).click();
	await phone.getByText("It costs 6 coins. You'll have 2 left.").waitFor();
	await shot(phone, 'buy');
	await press(phone, 'Buy it');
	await phone.getByText('4 more to go').waitFor();
	await press(phone, 'Use it');
	await press(laptop, 'Board');
	await laptop.getByText('Sam wants to use this').waitFor();
	await shot(laptop, 'asked');
	await press(laptop, 'Not today');
	await phone.getByText('You can ask again later').waitFor();
	await shot(phone, 'store');
	await press(phone, 'Use it');
	await press(laptop, 'Given');
	await titled(laptop, 'Up for grabs');
	await phone.getByText('Your tickets').waitFor({ state: 'detached' });

	await press(laptop, 'Group');
	await titled(laptop, 'People');
	await row('Sam');
	await press(laptop, 'Give or take coins');
	await laptop.getByLabel('How many', { exact: true }).fill('4');
	await laptop.getByLabel('Why').fill('Great report card');
	await laptop.getByRole('dialog').getByRole('button', { name: 'Give some' }).click();
	await phone.getByText('6 coins', { exact: true }).first().waitFor();

	await press(laptop, 'Group');
	await row('Group goal');
	await laptop.getByLabel('Reward', { exact: true }).fill('Pizza night');
	await laptop.getByLabel('How much to earn together').fill('9');
	await press(laptop, 'Save');
	await laptop.getByText('Pizza night, 0 of 9').waitFor();
	await row('Extras');
	await laptop.getByLabel('What people earn').fill('stars');
	await press(laptop, 'Add a picture');
	await shot(laptop, 'currency');
	await laptop.getByLabel('Search, or type any emoji').fill('⭐');
	await press(laptop, '⭐');
	await laptop.getByLabel('Leaderboard').check();
	await press(laptop, 'Save');
	await laptop.getByText('Stars, golden tasks, streaks').waitFor();
	await press(laptop, 'Board');
	await press(laptop, 'Add a task');
	await laptop.getByLabel('Task', { exact: true }).fill('Walk the dog');
	await laptop.getByText('More options').click();
	await laptop.getByLabel('A leader checks it').uncheck();
	await laptop.getByLabel('Make it golden').check();
	await press(laptop, 'Add');
	await press(phone, 'Board');
	await phone.getByText('0 of 9, earned together').waitFor();
	const walk = phone.getByRole('listitem').filter({ hasText: 'Walk the dog' });
	await walk.getByText('pays double').waitFor();
	await shot(phone, 'golden');
	await walk.getByRole('button', { name: 'Claim' }).click();
	await walk.getByRole('button', { name: 'Done' }).click();
	await phone.getByRole('status').filter({ hasText: 'You all did it! Pizza night' }).waitFor();
	assert.equal(await phone.locator('.party div > span').count(), 10, 'a golden task drops what it paid, even when it reaches the goal');
	assert.equal(await laptop.locator('.party div > span').count(), 9, 'and everyone else sees what the goal took');
	await phone.waitForFunction(() => [...document.querySelectorAll('.party .icon')].some((coin) => coin.getBoundingClientRect().top > 300));
	await shot(phone, 'falling');
	await phone.getByText('16 stars', { exact: true }).first().waitFor();
	await titled(phone, 'Earned this week');
	await shot(phone, 'goal');
	await press(phone, 'You and this device');
	await phone.getByRole('button', { name: /^Notifications are off/ }).click();
	await phone.getByRole('button', { name: /^Notifications are on/ }).waitFor();
	await shot(phone, 'you');
	const { sent } = cloudflare.push;
	const hears = async (title: string) => {
		for (let tries = 0; sent.at(-1)?.title !== title && tries < 50; tries++) await phone.waitForTimeout(100);
		assert.equal(sent.at(-1)?.title, title);
		return sent.at(-1) as (typeof sent)[number];
	};
	const { endpoint, message } = await hears('Notifications are on');
	assert.deepEqual(await deliver(phone, message), [{ title: 'Notifications are on', body: "You'll hear about your tasks, coins, and tickets." }]);

	const giveStar = async () => {
		await press(laptop, 'Give or take stars');
		await laptop.getByLabel('How many', { exact: true }).fill('1');
		await laptop.getByRole('dialog').getByRole('button', { name: 'Give some' }).click();
		await laptop.getByRole('dialog').waitFor({ state: 'detached' });
	};
	await press(laptop, 'Group');
	await row('Sam');
	cloudflare.push.drop(endpoint);
	const renewed = phone.waitForResponse((response) => response.url().endsWith('/push') && response.request().method() === 'POST');
	// The first one finds out that the address is gone, and the second one tells the page.
	await giveStar();
	await giveStar();
	await renewed;
	await giveStar();
	assert.notEqual((await hears('You got 1 star!')).endpoint, endpoint, 'a page that is open replaces an address that stopped working');
	await phone.getByRole('button', { name: /^Notifications are on/ }).click();
	await phone.getByRole('button', { name: /^Notifications are off/ }).waitFor();
	await press(phone, 'Sound is on');
	await phone.reload();
	await press(phone, 'You and this device');
	await phone.getByText('Sound is off').waitFor();
	await press(phone, 'Close');
	assert.equal(await phone.getByRole('status').filter({ hasText: 'You' }).count(), 0, 'coins that were already celebrated stay quiet');
	await press(laptop, 'Group');

	await press(laptop, 'Board');
	await press(laptop, 'Add a task');
	const teamwork = laptop.getByRole('combobox', { name: /^Teamwork/ });
	await laptop.getByLabel('Task', { exact: true }).fill('Rake the leaves');
	await laptop.getByRole('spinbutton', { name: 'Reward' }).fill('11');
	await laptop.getByText('More options').click();
	await teamwork.selectOption('A team splits the reward');
	await laptop.getByText('3 people who split 11 get 4 each').waitFor();
	await laptop.getByRole('combobox', { name: /^If it doesn't split evenly/ }).selectOption('The rest goes to people you pick');
	assert.ok(await laptop.getByRole('button', { name: 'Add', exact: true }).isDisabled(), 'someone has to get the rest');
	await laptop.getByRole('checkbox', { name: 'Sam' }).check({ force: true });
	await shot(laptop, 'teamwork');
	await press(laptop, 'Add');
	const leaves = (page: Page) => page.getByRole('listitem').filter({ hasText: 'Rake the leaves' });
	await leaves(phone).getByRole('button', { name: 'Claim' }).click();
	await leaves(laptop).getByText('Sam is on it').waitFor();
	assert.equal(await leaves(laptop).getByRole('button', { name: 'Claim' }).count(), 0, 'only whoever claimed it picks the team');
	await leaves(phone).getByRole('button', { name: 'Add people' }).waitFor();
	await shot(phone, 'claimed');
	const picks = (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true });
	await leaves(phone).getByRole('button', { name: 'Add people' }).click();
	assert.equal(await picks(phone, 'Sam').count(), 0, 'whoever claimed it stays on the team');
	await picks(phone, 'Dad').click();
	await shot(phone, 'addPeople');
	await press(phone, 'Save');
	await leaves(phone).getByText('With Dad.').waitFor();
	await leaves(phone).getByText('6 stars').waitFor();
	await leaves(laptop).getByText('Helping Sam.').waitFor();
	await leaves(laptop).getByText('5 stars').waitFor();
	await leaves(laptop).getByRole('button', { name: 'Done' }).waitFor();
	await shot(phone, 'together');
	await shot(laptop, 'helping');
	await leaves(laptop).getByRole('button', { name: 'Leave' }).click();
	await leaves(phone).getByText('11 stars').waitFor();
	await leaves(laptop).getByRole('button', { name: 'Change' }).click();
	assert.equal(await picks(laptop, 'Sam').getAttribute('aria-pressed'), 'true');
	await picks(laptop, 'Dad').click();
	await shot(laptop, 'team');
	await press(laptop, 'Save');
	await leaves(phone).getByRole('button', { name: 'Team' }).waitFor();
	await leaves(phone).getByRole('button', { name: 'Done' }).click();
	await phone.getByText('6 more on the way').waitFor();
	await leaves(laptop).getByText('Done by Sam and Dad').waitFor();
	await leaves(laptop).getByRole('button', { name: 'Approve' }).click();
	await phone.getByRole('status').filter({ hasText: 'You got 6 stars!' }).waitFor();

	await press(laptop, 'Add a task');
	await press(laptop, 'Rake the leaves');
	assert.equal(await teamwork.inputValue(), 'split', 'an earlier task brings back how its team is paid');
	await press(laptop, 'Close');

	await press(laptop, 'Group');
	await press(laptop, 'Add a person');
	await laptop.getByLabel('Name').fill('Kim');
	assert.equal(await laptop.getByLabel('Your own PIN').count(), 0);
	await laptop.getByRole('checkbox', { name: /^Leader/ }).check({ force: true });
	await laptop.getByLabel('Your own PIN').pressSequentially('0000');
	await shot(laptop, 'newLeader');
	await laptop.getByRole('dialog').getByRole('button', { name: 'Add a person' }).click();
	await says(laptop, "That's not the PIN");
	await laptop.getByRole('checkbox', { name: /^Leader/ }).uncheck({ force: true });
	await laptop.getByLabel('Your own PIN').waitFor({ state: 'detached' });
	await laptop.getByRole('dialog').getByRole('button', { name: 'Add a person' }).click();
	await laptop.getByRole('dialog').waitFor({ state: 'detached' });
	await press(laptop, 'Board');
	await press(laptop, 'Add a task');
	await laptop.getByLabel('Task', { exact: true }).fill('Clean the garage');
	await laptop.getByRole('spinbutton', { name: 'Reward' }).fill('9');
	await laptop.getByText('More options').click();
	await teamwork.selectOption('A team splits the reward');
	await press(laptop, 'Add');
	const garage = (page: Page) => page.getByRole('listitem').filter({ hasText: 'Clean the garage' });
	await garage(laptop).getByRole('button', { name: 'Claim' }).click();
	await garage(laptop).getByRole('button', { name: 'Add people' }).click();
	await picks(laptop, 'Sam').click();
	await press(laptop, 'Save');
	await garage(phone).getByText('Helping Dad.').waitFor();
	await shot(phone, 'helper');
	await garage(phone).getByRole('button', { name: 'Add people' }).click();
	await picks(phone, 'Kim').click();
	assert.equal(await picks(phone, 'Dad').count(), 0, 'a helper can only add people');
	assert.equal(await phone.getByText('Put it back on the board').count(), 0);
	await shot(phone, 'helperAdds');
	await press(phone, 'Save');
	await garage(laptop).getByText('With Sam and Kim.').waitFor();
	assert.equal(await garage(phone).getByRole('button', { name: 'Add people' }).count(), 0, 'nobody is left to add');
	await garage(laptop).getByRole('button', { name: 'Leave' }).click();
	await garage(phone).getByText('With Kim.').waitFor();
	await garage(phone).getByRole('button', { name: 'Leave' }).waitFor();
	await garage(phone).getByRole('button', { name: 'Done' }).click();
	await garage(laptop).getByText('Done by Sam and Kim').waitFor();
	await garage(laptop).getByRole('button', { name: 'Approve' }).click();
	await garage(laptop).waitFor({ state: 'detached' });
	await press(laptop, 'Group');

	assert.equal(await phone.getByRole('button', { name: 'Group' }).count(), 0, 'only leaders have the history, and the rest of the Group tab');
	await row('History');
	await titled(laptop, 'History');
	await leaves(laptop).getByText('Sam did it with Dad').first().waitFor();
	for (const what of ['Sam claimed it', 'Sam added Dad to the team', 'Dad left the team', 'Dad joined the team']) await leaves(laptop).getByText(what).first().waitFor();
	await dishes(laptop).getByText('Checked by Dad').waitFor();
	await laptop.getByText('Great report card').waitFor();
	const entry = (title: string, says: string) => laptop.getByRole('listitem').filter({ has: laptop.getByText(title, { exact: true }) }).filter({ hasText: says });
	await entry('Kim', 'Dad added them to the group').waitFor();
	await entry('Rake the leaves', 'Dad added it').getByText('11 stars').first().waitFor();
	await shot(laptop, 'history');
	await entry('Dad', 'Set their own PIN').first().waitFor();
	await entry('Shared device', 'Dad made an invite').waitFor();
	assert.equal(await entry('Sam', 'Dad made an invite').count(), 1, 'an open invite stays the same one');
	await entry('Dad', 'Joined by setting up the group').waitFor();

	await press(laptop, 'Back');
	await shot(laptop, 'manage');
	await row('Repeating tasks');
	await laptop.getByText('Every day, 12:00 AM').waitFor();
	await shot(laptop, 'repeating');
	await row('Feed the cat');
	await laptop.getByRole('combobox', { name: /^Repeat/ }).selectOption('On days of the week');
	for (const day of ['Sun', 'Tue', 'Thu', 'Fri', 'Sat']) await laptop.getByRole('checkbox', { name: day }).uncheck({ force: true });
	await laptop.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
	await laptop.getByText('Mon and Wed, 12:00 AM').waitFor();
	await press(laptop, 'Board');
	await laptop.getByRole('listitem').filter({ hasText: 'Feed the cat' }).getByRole('button', { name: 'Edit' }).click();
	await press(laptop, 'Delete the task');
	await laptop.getByRole('dialog', { name: 'Delete Feed the cat?' }).getByRole('button', { name: 'Delete the task' }).click();
	await titled(laptop, 'Coming up');
	await shot(laptop, 'comingUp');
	const soon = laptop.getByRole('listitem').filter({ hasText: 'Shows up' });
	await soon.getByRole('button', { name: 'Edit' }).click();
	const repeating = laptop.getByRole('dialog', { name: 'Edit the repeating task' });
	await shot(laptop, 'editComingUp');
	await repeating.getByLabel('Task', { exact: true }).fill('Feed the cats');
	await repeating.getByRole('button', { name: 'Save' }).click();
	await soon.getByText('Feed the cats').waitFor();
	await soon.getByRole('button', { name: 'Edit' }).click();
	await repeating.getByLabel('Task', { exact: true }).fill('Feed the cat');
	await repeating.getByRole('button', { name: 'Save' }).click();
	await soon.getByText('Feed the cat', { exact: true }).waitFor();
	await press(laptop, 'Group');
	await row('Repeating tasks');
	await row('Feed the cat');
	await press(laptop, 'Stop repeating it');
	const stopping = laptop.getByRole('dialog', { name: 'Stop repeating Feed the cat?' });
	await shot(laptop, 'stopRepeating');
	await stopping.getByRole('button', { name: 'Stop repeating it' }).click();
	await titled(laptop, 'Nothing repeats yet');
	await press(laptop, 'Back');
	await row('Settings');
	const download = laptop.waitForEvent('download');
	await press(laptop, 'Download everything');
	const file = await download;
	assert.match(file.suggestedFilename(), /^chored-\d{4}-\d\d-\d\d\.json$/);
	assert.equal(JSON.parse(await readFile(await file.path(), 'utf8')).people[1].name, 'Sam');

	await press(laptop, 'Back');
	await row('Devices');
	await shot(laptop, 'devices');
	const devicesBefore = await laptop.getByRole('button', { name: 'Disconnect' }).count();
	pretendAbility = 6;
	await Promise.all([laptop.reload(), phone.reload()]);
	await titled(laptop, 'An update is ready');
	await titled(phone, 'Hi, Sam');
	assert.equal(await phone.getByText('An update is ready').count(), 0, 'members keep going, and only leaders hear about it');
	await press(laptop, 'Add a task');
	await laptop.getByText('More options').click();
	await laptop.getByLabel('A leader checks it').waitFor();
	assert.equal(await teamwork.count(), 0, 'an older group has no teamwork to set');
	await press(laptop, 'Close');
	await press(phone, 'You and this device');
	await phone.getByRole('dialog').getByRole('button', { name: /^Sound/ }).waitFor();
	assert.equal(await phone.getByRole('button', { name: /^Notifications/ }).count(), 0, 'an older group has no notifications to turn on');
	assert.equal(await phone.getByRole('button', { name: /^Sign out/ }).count(), 0, 'and nobody can sign out');
	assert.equal(await phone.getByRole('button', { name: 'Change your picture' }).count(), 0, 'and only leaders change pictures');
	await press(phone, 'Close');
	await press(laptop, 'You and this device');
	await press(laptop, 'Change your PIN');
	await laptop.getByLabel('New 4-digit PIN').waitFor();
	assert.equal(await laptop.getByLabel('Your PIN now').count(), 0, "an older group wouldn't check it");
	await press(laptop, 'Close');
	approve = false;
	await press(laptop, 'Update the group');
	await laptop.getByRole('link', { name: 'Answer' }).click();
	await titled(laptop, 'An update is ready');
	approve = true;
	await press(laptop, 'Update the group');
	await laptop.getByRole('link', { name: 'Answer' }).click();
	await titled(laptop, 'Hi, Dad');
	assert.equal(await laptop.getByText('An update is ready').count(), 0);
	await press(laptop, 'Group');
	await row('Devices');
	assert.equal(await laptop.getByRole('button', { name: 'Disconnect' }).count(), devicesBefore, 'an update keeps the same device');

	await phone.reload();
	await phone.evaluate(() => {
		Object.defineProperty(navigator, 'userAgent', { value: 'iPhone' });
		Reflect.deleteProperty(window, 'PushManager');
	});
	await press(phone, 'You and this device');
	await phone.getByRole('button', { name: /^Notifications are off/ }).click();
	await says(phone, 'First put Chored on your home screen');
	await shot(phone, 'iphone');
	await press(phone, 'Put Chored on your home screen');
	await press(phone, 'Copy my link');
	await phone.getByRole('button', { name: 'Copied' }).waitFor();
	const ownLink = await phone.evaluate(() => navigator.clipboard.readText());
	await shot(phone, 'homescreen');
	await phone.getByRole('button', { name: 'Close' }).last().click();
	await press(phone, 'Close');
	const icon = await newDevice();
	await icon.getByLabel('Paste your invite link').fill('nonsense');
	await press(icon, 'Join');
	await says(icon, "isn't an invite link");
	await icon.getByLabel('Paste your invite link').fill(ownLink);
	await press(icon, 'Join');
	await press(icon, "Yes, I'm Sam");
	await titled(icon, 'Hi, Sam');
	await icon.getByRole('link', { name: 'Privacy' }).scrollIntoViewIfNeeded();
	await shot(icon, 'footer');
	await icon.getByRole('link', { name: 'Privacy' }).click();
	await titled(icon, 'Who has your data');
	await shot(icon, 'privacy');
	await icon.getByRole('link', { name: 'Back to Chored' }).click();
	await titled(icon, 'Hi, Sam');

	await press(icon, 'You and this device');
	await shot(icon, 'youPicture');
	await press(icon, 'Change your picture');
	await titled(icon, 'Your picture');
	assert.ok(await icon.getByRole('button', { name: 'Save' }).isDisabled(), 'nothing is new yet');
	assert.equal(await icon.getByText('Use a photo').count(), 0, 'only leaders add photos');
	await icon.getByLabel('Search, or type any emoji').fill('octopus');
	await press(icon, '🐙');
	await icon.getByLabel('Color 5').check({ force: true });
	await shot(icon, 'ownPicture');
	await press(icon, 'Save');
	await icon.getByRole('dialog').waitFor({ state: 'detached' });
	await icon.getByRole('button', { name: 'You and this device' }).getByText('🐙').waitFor();
	await shot(icon, 'newPicture');
	const second = icon.locator('.podium > li').filter({ hasText: 'each' });
	for (const name of ['Dad', 'Kim']) await second.getByText(name, { exact: true }).waitFor();
	assert.equal(await second.getAttribute('value'), '2', 'people who earned the same share a step');

	await laptop.getByRole('listitem').filter({ hasText: 'Sam: ' }).first().getByRole('button', { name: 'Disconnect' }).click();
	await laptop.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
	await titled(phone, "This device isn't connected");

	const newPhone = await newDevice();
	await authorize(newPhone);
	await titled(newPhone, 'Welcome back');
	await newPhone.getByText('If you had a PIN, this removes it').waitFor();
	await shot(newPhone, 'welcomeBack');
	await press(newPhone, 'Dad');
	await titled(newPhone, 'Hi, Dad');
	await press(newPhone, 'You and this device');
	await press(newPhone, 'Set a PIN');
	await newPhone.getByLabel('New 4-digit PIN').pressSequentially('2468');
	await newPhone.getByRole('dialog').waitFor({ state: 'detached' });
	await laptop.reload();
	await titled(laptop, 'Hi, Dad');

	const lawn = (page: Page) => page.getByRole('listitem').filter({ hasText: 'Mow the lawn' });
	const plants = (page: Page) => page.getByRole('listitem').filter({ hasText: 'Water the plants' });
	for (const [name, hours] of [['Mow the lawn', -1], ['Water the plants', 1]] as const) {
		const due = Date.now() + hours * 3_600_000 - new Date().getTimezoneOffset() * 60_000;
		await press(laptop, 'Add a task');
		await laptop.getByLabel('Task', { exact: true }).fill(name);
		await laptop.getByText('More options').click();
		await laptop.getByLabel('Due', { exact: true }).fill(new Date(due).toISOString().slice(0, 16));
		await laptop.getByLabel('Make it golden').setChecked(hours < 0);
		await press(laptop, 'Add');
		await laptop.getByRole('dialog').waitFor({ state: 'detached' });
	}
	await icon.clock.install();
	await icon.reload();
	await lawn(icon).getByText('Overdue').waitFor();
	await plants(icon).getByRole('button', { name: 'Claim' }).click();
	await plants(icon).getByRole('button', { name: 'Done' }).waitFor();
	assert.equal(await plants(icon).getByText('Overdue').count(), 0);
	await icon.clock.fastForward('02:00:00');
	await plants(icon).getByText('Overdue').waitFor();
	await shot(icon, 'overdue');
	await icon.emulateMedia({ colorScheme: 'dark' });
	await shot(icon, 'overdueDark');
	await plants(icon).getByRole('button', { name: 'Done' }).click();
	await plants(icon).getByText('Waiting for a leader').waitFor();
	assert.equal(await plants(icon).getByText('Overdue').count(), 0, 'a task that is done is no longer overdue');

	await lawn(laptop).getByRole('button', { name: 'Edit' }).click();
	await laptop.getByLabel('Note').fill('Only the front');
	await press(laptop, 'Delete the task');
	const deleting = laptop.getByRole('dialog', { name: 'Delete Mow the lawn?' });
	await shot(laptop, 'delete');
	await deleting.getByRole('button', { name: 'Close' }).click();
	await deleting.waitFor({ state: 'detached' });
	assert.equal(await laptop.getByLabel('Note').inputValue(), 'Only the front', 'someone who changes their mind is back where they were');
	assert.equal(await lawn(icon).count(), 1);
	await press(laptop, 'Delete the task');
	await deleting.getByRole('button', { name: 'Delete the task' }).click();
	await laptop.getByRole('dialog').first().waitFor({ state: 'detached' });
	await lawn(icon).waitFor({ state: 'detached' });

	await press(icon, 'You and this device');
	await shot(icon, 'youSignOut');
	await icon.getByRole('button', { name: /^Sign out/ }).click();
	await titled(icon, 'Choose a PIN first');
	await shot(icon, 'pinFirst');
	await icon.getByLabel('New 4-digit PIN').pressSequentially('1357');
	await titled(icon, 'Sign out on this device?');
	await shot(icon, 'signOut');
	await press(icon, 'Sign out');
	await titled(icon, "Who's here?");
	await icon.reload();
	await titled(icon, "Who's here?");
	await press(icon, 'Dad');
	await icon.getByLabel('Your PIN').pressSequentially('2468');
	await titled(icon, 'Hi, Dad');
	await press(icon, 'You and this device');
	await icon.getByRole('dialog').getByRole('button', { name: /^Sound/ }).waitFor();
	assert.equal(await icon.getByRole('dialog').getByRole('link').count(), 0, 'the privacy page is not in the menu');
	assert.equal(await icon.getByRole('button', { name: /PIN|Notifications/ }).count(), 0, "someone else's device has nothing of theirs to change");
	await shot(icon, 'youBorrowed');
	await icon.getByRole('dialog').getByRole('button', { name: /^Sign out/ }).click();
	await titled(icon, "Who's here?");
	await press(icon, 'Sam');
	await icon.getByLabel('Your PIN').pressSequentially('1357');
	await titled(icon, 'Hi, Sam');
	assert.equal(await icon.getByRole('button', { name: 'Sign out' }).count(), 0, 'their own device is theirs again, with signing out only behind their face');
	await press(icon, 'You and this device');
	await press(icon, 'Change your PIN');
	await icon.getByText('Forgot yours? Ask a leader to change it.').waitFor();
	await press(icon, 'Remove the PIN');
	assert.equal(await icon.getByRole('dialog').count(), 1, 'removing it takes the PIN too');
	await icon.getByLabel('Your PIN now').pressSequentially('1357');
	await shot(icon, 'changePin');
	await press(icon, 'Remove the PIN');
	await icon.getByRole('dialog').waitFor({ state: 'detached' });
	await press(icon, 'You and this device');
	await icon.getByRole('button', { name: 'Set a PIN' }).waitFor();

	const old = { is: 'person', you: { id: 'x', name: 'Dad', face: '0🦊', role: 'leader', hasPin: false }, isShared: false, people: [], devices: [] };
	await newPhone.context().route('https://*.workers.dev/**', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type' }, json: old }));
	await newPhone.reload();
	await titled(newPhone, 'Your group needs an update');

	await newPhone.context().route('https://*.workers.dev/**', (route) => route.abort());
	await newPhone.reload();
	await titled(newPhone, "Your group isn't answering");
	await press(newPhone, 'Set up again');
	await titled(newPhone, 'Set up your group');

	const stranger = await newDevice(`${PAGE}/?code=stolen&state=made-up`);
	await says(stranger, 'start in this window');

	assert.deepEqual(pageProblems, []);
	console.log('The browser test passed.');
} finally {
	await browser.close();
	await site.close();
	await cloudflare.stop();
}
