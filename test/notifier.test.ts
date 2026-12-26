import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Person, Task } from '../shared/api.ts';
import { startFamily } from './family.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
let family: Awaited<ReturnType<typeof startFamily>>;
let sam: Person;
let phone: string;
/** Where the notifications for Sam's phone and Dad's laptop go. */
let [samHears, dadHears]: string[] = [];

beforeEach(async () => {
	family = await startFamily();
	await family.lead('POST /settings', { checked: true, reward: 5, timeZone: 'UTC' });
	sam = await family.add('Sam');
	phone = await family.connect(sam.id);
	[samHears, dadHears] = [await family.notify(phone), await family.notify(family.dad, 'https://web.push.apple.com')];
	await heard(2);
});
afterEach(() => family.cloudflare.stop());

const DISHES = { title: 'Dishes', icon: '🍽️', note: null, reward: 8, golden: false, checked: true, due: null, minutes: null, reserved: null };

/** Waits for this many notifications, takes them, and returns who got what. */
async function heard(count: number) {
	const { sent } = family.cloudflare.push;
	await vi.waitFor(() => expect(sent.length).toBeGreaterThanOrEqual(count), { timeout: 3000 });
	return sent.splice(0).map(({ endpoint, title, body }) => [{ [samHears ?? '']: 'Sam', [dadHears ?? '']: 'Dad' }[endpoint], title, body]);
}

/** Runs something that nobody should hear about. The coins at the end prove that the group had time to send more. */
async function quietly(run: () => Promise<unknown>) {
	await run();
	await family.lead('POST /coins', { person: sam.id, amount: 1, note: 'The end' });
	expect(await heard(1)).toEqual([['Sam', 'You got 1 coin!', 'The end']]);
}

const asSam = (route: string, input: object = {}) => family.call(phone, route, input);
async function add(details: Partial<Task> = {}): Promise<string> {
	const { tasks } = await family.lead('POST /tasks', { ...DISHES, ...details });
	return tasks.find(({ title, state }) => title === (details.title ?? DISHES.title) && state.is === 'open')?.id ?? '';
}

test('turning notifications on says so on that device, and turning them off stops them', async () => {
	const mom = await family.add('Mom', 'leader');
	const tablet = await family.connect(mom.id);
	const { key } = (await family.call(tablet, 'GET /push/key')).body;
	expect((await family.call(tablet, 'GET /group')).body.push).toBe(null);
	const address = family.cloudflare.push.subscribe(key);
	expect((await family.call(tablet, 'POST /push', address)).body.push).toBe(address.endpoint);
	expect(await heard(1)).toEqual([[undefined, 'Notifications are on', "You'll hear about your tasks, coins, and tickets."]]);

	expect((await family.call(tablet, 'POST /push/off')).body.push).toBe(null);
	await asSam('POST /tasks/suggest', { title: 'Wash the car', note: null });
	expect(await heard(1)).toEqual([['Dad', 'Sam has an idea', 'Wash the car']]);
});

test('a leader hears what needs them, and the person hears how it went', async () => {
	const task = await add();
	await quietly(() => asSam('POST /tasks/claim', { task }));
	await asSam('POST /tasks/done', { task });
	expect(await heard(1)).toEqual([['Dad', 'Sam finished a task', '🍽️ Dishes is ready for you to check.']]);
	await family.lead('POST /tasks/send-back', { task, note: 'Dry them' });
	expect(await heard(1)).toEqual([['Sam', 'Not finished yet', '🍽️ Dishes: Dry them']]);
	await asSam('POST /tasks/done', { task });
	await heard(1);
	await family.lead('POST /tasks/approve', { task });
	expect(await heard(1)).toEqual([['Sam', 'You got 8 coins!', '🍽️ Dishes']]);
});

test('nobody hears about what they did themselves', async () => {
	await quietly(async () => {
		const unchecked = await add({ checked: false });
		for (const route of ['POST /tasks/claim', 'POST /tasks/done']) await asSam(route, { task: unchecked });
		const own = await add();
		for (const route of ['POST /tasks/claim', 'POST /tasks/done']) await family.lead(route, { task: own });
	});
});

test('people hear when someone gives them a task, and not about every new one', async () => {
	await quietly(() => add());
	await add({ reserved: sam.id });
	expect(await heard(1)).toEqual([['Sam', 'Dad gave you a task', '🍽️ Dishes, for 8 coins']]);
	const task = await add({ title: 'Walk the dog', icon: null, golden: true });
	await family.lead('POST /tasks/assign', { task, person: sam.id });
	expect(await heard(1)).toEqual([['Sam', 'Dad gave you a task', 'Walk the dog, for 16 coins']]);
});

test('a leader hears about a ticket, and its owner hears the answer', async () => {
	const { store } = await family.lead('POST /items', { title: 'Pick the movie', icon: null, note: null, price: 6, stock: null, weekly: null });
	await family.lead('POST /coins', { person: sam.id, amount: 6, note: null });
	expect(await heard(1)).toEqual([['Sam', 'You got 6 coins!', "They're from Dad."]]);
	const { tickets } = (await asSam('POST /items/buy', { item: store[0]?.id, price: 6 })).body;
	const ticket = tickets[0].id;
	const answers = [
		['decline', 'Not today', 'You still have your ticket for Pick the movie. You can ask again later.'],
		['refund', 'You got 6 coins back', 'Pick the movie'],
	];
	for (const [answer, title, body] of answers) {
		await asSam('POST /tickets/use', { ticket });
		expect(await heard(1)).toEqual([['Dad', 'Sam wants to use a ticket', 'Pick the movie']]);
		await family.lead(`POST /tickets/${answer}`, { ticket });
		expect(await heard(1)).toEqual([['Sam', title, body]]);
	}
});

test('everyone hears that the goal is reached, except whoever did it', async () => {
	await family.lead('POST /goal', { title: 'Pizza night', icon: null, amount: 8 });
	const task = await add({ checked: false });
	await asSam('POST /tasks/claim', { task });
	await asSam('POST /tasks/done', { task });
	expect(await heard(1)).toEqual([['Dad', 'You all did it!', 'Pizza night']]);
});

test('everyone hears about the golden task of the day', async () => {
	const midnight = Math.floor(Date.now() / DAY) * DAY;
	const to = (day: number, hour: number) => family.cloudflare.skipAhead(midnight + day * DAY + hour * HOUR - Date.now());
	// Today's turn may still be ahead. This gets past it while there is nothing to turn golden.
	await to(0, 18);
	await add();
	await to(1, 17.1);
	await family.lead('GET /group');
	const golden = ['A task turned golden!', '🍽️ Dishes pays double now: 16 coins.'];
	expect((await heard(2)).sort()).toEqual([['Dad', ...golden], ['Sam', ...golden]]);
});

test('someone hears once that their time is almost up, with no page open', async () => {
	const task = await add({ minutes: 60 });
	await asSam('POST /tasks/claim', { task });
	await family.cloudflare.skipAhead(45 * MINUTE - 1500);
	// The runtime's alarm goes by the real clock, so a change has to set it again after the skip.
	await family.lead('POST /settings', { checked: true, reward: 5, timeZone: 'UTC' });
	expect(family.cloudflare.push.sent).toEqual([]);
	// Nothing asks the group for anything here. It wakes up by itself.
	await vi.waitFor(() => expect(family.cloudflare.push.sent).toHaveLength(1), { timeout: 5000 });
	expect(family.cloudflare.push.sent[0]?.seconds).toBe(15 * 60);
	expect(await heard(1)).toEqual([['Sam', '15 minutes left', 'Finish Dishes, or it goes back on the board.']]);
	await family.cloudflare.skipAhead(50 * MINUTE);
	await quietly(() => family.lead('GET /group'));
});

const dueIn = (time: number) => new Date(Date.now() + time).toISOString();

test('everyone on a task hears once that it is almost due, with no page open', async () => {
	const task = await add({ due: dueIn(4 * HOUR), teamwork: { is: 'each' } });
	const { you: dad } = await family.lead('GET /group');
	await asSam('POST /tasks/claim', { task });
	await asSam('POST /tasks/team', { task, people: [sam.id, dad.id] });
	await heard(1);
	await family.cloudflare.skipAhead(3 * HOUR - 1500);
	// The runtime's alarm goes by the real clock, so a change has to set it again after the skip.
	await family.lead('POST /settings', { checked: true, reward: 5, timeZone: 'UTC' });
	expect(family.cloudflare.push.sent).toEqual([]);
	await vi.waitFor(() => expect(family.cloudflare.push.sent).toHaveLength(2), { timeout: 5000 });
	expect(family.cloudflare.push.sent.map(({ seconds }) => seconds)).toEqual([60 * 60, 60 * 60]);
	const reminder = ['Due in 1 hour', "Don't forget: Dishes"];
	expect((await heard(2)).sort()).toEqual([['Dad', ...reminder], ['Sam', ...reminder]]);
	await family.cloudflare.skipAhead(3.5 * HOUR);
	await quietly(() => family.lead('GET /group'));
});

test('nobody is reminded of a task that is unclaimed, done, or already overdue', async () => {
	// A task without a reward never turns golden, which everyone would hear about.
	await add({ title: 'Unclaimed', reward: 0, due: dueIn(4 * HOUR) });
	const [done, late] = [await add({ title: 'Done', due: dueIn(4 * HOUR) }), await add({ title: 'Late', due: dueIn(-HOUR) })];
	for (const task of [done, late]) await asSam('POST /tasks/claim', { task });
	await asSam('POST /tasks/done', { task: done });
	await heard(1);
	await family.cloudflare.skipAhead(3.5 * HOUR);
	await quietly(() => family.lead('GET /group'));
});

test('a reminder that comes too late is left out', async () => {
	await asSam('POST /tasks/claim', { task: await add({ due: dueIn(4 * HOUR) }) });
	await family.cloudflare.skipAhead(5 * HOUR);
	await quietly(() => family.lead('GET /group'));
});

test('someone whose time runs out before a task is due hears only about that', async () => {
	await asSam('POST /tasks/claim', { task: await add({ minutes: 240, due: dueIn(4.1 * HOUR) }) });
	await family.cloudflare.skipAhead(3.5 * HOUR);
	await family.lead('GET /group');
	expect(await heard(1)).toEqual([['Sam', '30 minutes left', 'Finish Dishes, or it goes back on the board.']]);
	await quietly(() => family.lead('GET /group'));
});

test('someone who signed out still hears what is theirs on their own device', async () => {
	await asSam('POST /pin', { pin: '1357' });
	await asSam('POST /sign-out');
	await family.lead('POST /coins', { person: sam.id, amount: 1, note: 'Nice' });
	expect(await heard(1)).toEqual([['Sam', 'You got 1 coin!', 'Nice']]);
	expect((await asSam('POST /tap', { person: sam.id, pin: '1357' })).body.push).toBe(samHears);
});

test('a device that stopped listening is marked, and gets a new address', async () => {
	family.cloudflare.push.drop(samHears ?? '');
	await family.lead('POST /coins', { person: sam.id, amount: 1, note: null });
	await vi.waitFor(async () => expect((await asSam('GET /group')).body.push).toBe(''));
	samHears = await family.notify(phone);
	await quietly(async () => {});
});

test('a disconnected device hears nothing more', async () => {
	const { lead } = await family.lead('GET /group');
	const device = lead.devices.find(({ person }) => person === sam.id)?.id;
	await family.lead('POST /devices/disconnect', { device });
	await family.lead('POST /coins', { person: sam.id, amount: 1, note: null });
	phone = await family.connect(sam.id);
	samHears = await family.notify(phone);
	expect(await heard(1)).toEqual([['Sam', 'Notifications are on', "You'll hear about your tasks, coins, and tickets."]]);
});

test('a moment that reaches more devices than one run may send to still reaches them all', async () => {
	for (let i = 0; i < 50; i++) await family.notify(await family.connect(sam.id));
	await heard(50);
	await family.lead('POST /coins', { person: sam.id, amount: 1, note: 'For everyone' });
	expect(await heard(51)).toHaveLength(51);
}, 30_000);

test('a group sends only to push services, and never to a shared device', async () => {
	const address = family.cloudflare.push.subscribe('');
	for (const endpoint of ['https://example.com/push', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.example.com/x', 'https://example.com/https://fcm.googleapis.com/x']) {
		expect((await asSam('POST /push', { ...address, endpoint })).status).toBe(400);
	}
	expect((await asSam('POST /push', { ...address, p256dh: 'short' })).status).toBe(400);
	const tablet = await family.connect(null);
	await family.call(tablet, 'POST /tap', { person: sam.id });
	expect((await family.call(tablet, 'POST /push', address)).status).toBe(403);
});

test('two devices that ask at the same moment get the same key', async () => {
	const other = await startFamily();
	try {
		const answers = await Promise.all([1, 2, 3, 4].map(() => other.call(other.dad, 'GET /push/key')));
		expect(new Set(answers.map(({ body }) => body.key)).size).toBe(1);
	} finally {
		await other.cloudflare.stop();
	}
});

test('the download has no keys or addresses for notifications', async () => {
	const text = JSON.stringify((await family.call(family.dad, 'GET /export')).body);
	for (const secret of [samHears, dadHears, 'push']) expect(text).not.toContain(secret);
});
