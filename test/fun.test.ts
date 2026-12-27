import { afterEach, beforeEach, expect, test } from 'vitest';
import { weekStart } from '../group/schedule.ts';
import type { Extras, Person, Task } from '../shared/api.ts';
import { placesOf } from '../src/places.ts';
import { startFamily } from './family.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let family: Awaited<ReturnType<typeof startFamily>>;
let sam: Person;
let phone: string;

beforeEach(async () => {
	family = await startFamily();
	await family.lead('POST /settings', { checked: true, reward: 5, timeZone: 'UTC' });
	sam = await family.add('Sam');
	phone = await family.connect(sam.id);
});
afterEach(() => family.cloudflare.stop());

const DISHES = { title: 'Dishes', icon: null, note: null, reward: 5, golden: false, checked: false, due: null, minutes: null, reserved: null };
const EXTRAS: Extras = { currency: { name: 'coins', icon: null }, celebrates: true, hasGolden: false, hasStreaks: true, hasLeaderboard: false };

const call = (secret: string, route: string, input?: object) => family.call(secret, route, input);
const samNow = async () => (await call(phone, 'GET /group')).body;
const midnight = Math.floor(Date.now() / DAY) * DAY;
/** Moves to an hour of the day, a number of days from today. */
const to = (day: number, hour = 12) => family.cloudflare.skipAhead(midnight + day * DAY + hour * HOUR - Date.now());

async function add(details: Partial<Task> = {}): Promise<string> {
	const { tasks } = await family.lead('POST /tasks', { ...DISHES, title: crypto.randomUUID(), ...details });
	return tasks.find(({ state }) => state.is === 'open')?.id ?? '';
}

async function finish(details: Partial<Task> = {}): Promise<string> {
	const task = await add(details);
	await call(phone, 'POST /tasks/claim', { task });
	await call(phone, 'POST /tasks/done', { task });
	return task;
}

test('a golden task pays double, and stays golden when someone gives it back', async () => {
	const task = await add({ golden: true, reward: 7 });
	await call(phone, 'POST /tasks/claim', { task });
	expect((await call(phone, 'POST /tasks/give-back', { task })).body.tasks).toMatchObject([{ golden: true, reward: 7 }]);
	await call(phone, 'POST /tasks/claim', { task });
	await call(phone, 'POST /tasks/done', { task });
	expect((await samNow()).coins).toBe(14);
	expect((await call(family.dad, 'GET /history')).body[0]).toMatchObject({ is: 'paid', amount: 14 });
	expect((await family.lead('GET /group')).lead.remembered[0]).toMatchObject({ reward: 7 });
});

test('one unclaimed task a day turns golden, between nine and five', async () => {
	// Today's turn may still be ahead. This gets past it while there is nothing to turn golden.
	await to(0, 18);
	for (let i = 0; i < 4; i++) await add();
	const golden = async () => (await samNow()).tasks.filter(({ golden }: Task) => golden).length;
	await to(1, 8.9);
	expect(await golden()).toBe(0);
	await to(1, 17.1);
	expect(await golden()).toBe(1);
	await to(1, 23);
	expect(await golden()).toBe(1);
	await to(2, 17.1);
	expect(await golden()).toBe(2);
	await family.lead('POST /extras', EXTRAS);
	await to(3, 17.1);
	expect(await golden()).toBe(2);
});

test('a streak counts days, and today is not missed until it is over', async () => {
	expect((await samNow()).fun.streak).toBe(0);
	for (const day of [1, 2, 3]) {
		await to(day);
		await finish();
		await finish();
	}
	expect((await samNow()).fun.streak).toBe(3);
	await to(4);
	expect((await samNow()).fun.streak).toBe(3);
	await finish();
	expect((await samNow()).fun.streak).toBe(4);
	await family.lead('POST /extras', { ...EXTRAS, hasStreaks: false });
	expect((await samNow()).fun.streak).toBeNull();
});

test('a streak forgives one missed day a week, and no more', async () => {
	for (const day of [1, 3]) {
		await to(day);
		await finish();
	}
	expect((await samNow()).fun.streak).toBe(2);
	await to(5);
	await finish();
	expect((await samNow()).fun.streak).toBe(2);
	for (const day of [6, 7, 8, 9, 10, 12]) {
		await to(day);
		await finish();
	}
	// It missed days 4 and 11, a week apart, and day 2.
	expect((await samNow()).fun.streak).toBe(8);
	await to(15);
	expect((await samNow()).fun.streak).toBe(0);
}, 20_000);

test('a streak uses the day a task was done, and not a task that was sent back', async () => {
	await to(1);
	const slow = await finish({ checked: true });
	await to(2);
	const wrong = await finish({ checked: true });
	expect((await samNow()).fun.streak).toBe(2);
	await family.lead('POST /tasks/send-back', { task: wrong, note: null });
	expect((await samNow()).fun.streak).toBe(1);
	await family.lead('POST /tasks/approve', { task: slow });
	expect((await samNow()).fun.streak).toBe(1);
});

test('everything anyone earns counts toward the goal, and spending does not', async () => {
	await finish();
	const goal = { title: 'Pizza night', icon: '🍕', amount: 12 };
	await family.lead('POST /goal', goal);
	expect((await samNow()).fun.goal).toEqual({ ...goal, earned: 0, isReached: false });
	await finish();
	await family.lead('POST /coins', { person: sam.id, amount: 50, note: null });
	const { store } = await family.lead('POST /items', { title: 'Movie', icon: null, note: null, price: 5, stock: null, weekly: null });
	await call(phone, 'POST /items/buy', { item: store[0]?.id, price: 5 });
	expect((await samNow()).fun.goal).toMatchObject({ earned: 5 });
	await family.lead('POST /goal', { ...goal, amount: 14 });
	const own = await add();
	await family.lead('POST /tasks/claim', { task: own });
	await family.lead('POST /tasks/done', { task: own });
	expect((await samNow()).fun.goal).toMatchObject({ amount: 14, earned: 10, isReached: false });
	await finish();
	expect((await samNow()).fun.goal).toMatchObject({ earned: 14, isReached: true });
	await family.lead('POST /goal', { ...goal, title: 'Zoo' });
	expect((await samNow()).fun.goal).toMatchObject({ title: 'Zoo', earned: 0, isReached: false });
	expect((await family.lead('POST /goal/remove')).fun.goal).toBeNull();
});

test('lowering a goal below what was earned reaches it', async () => {
	await family.lead('POST /goal', { title: 'Zoo', icon: null, amount: 100 });
	await finish();
	expect((await family.lead('POST /goal', { title: 'Zoo', icon: null, amount: 5 })).fun.goal).toMatchObject({ isReached: true });
});

test('the leaderboard starts off, ranks what was earned and not what is left, and starts over on Sunday', async () => {
	expect((await samNow()).fun.leaderboard).toBeNull();
	const sunday = weekStart(Date.now() + 8 * DAY, 'UTC');
	await family.cloudflare.skipAhead(sunday + 3 * DAY - Date.now());
	await family.lead('POST /extras', { ...EXTRAS, hasLeaderboard: true });
	await finish();
	const { you } = await family.lead('POST /coins', { person: sam.id, amount: -5, note: null });
	expect((await samNow()).fun.leaderboard).toEqual([
		{ person: sam.id, earned: 5 },
		{ person: you.id, earned: 0 },
	]);
	await family.cloudflare.skipAhead(sunday + 7 * DAY + HOUR - Date.now());
	expect((await samNow()).fun.leaderboard.map(({ earned }: { earned: number }) => earned)).toEqual([0, 0]);
});

test('people who earned the same share a place, and the next place skips ahead', () => {
	const places = (...amounts: number[]) => placesOf(amounts.map((earned) => ({ earned }))).map(({ place, earned, people }) => [place, earned, people.length]);
	expect(places(29, 12, 5)).toEqual([[1, 29, 1], [2, 12, 1], [3, 5, 1]]);
	expect(places(29, 5, 5)).toEqual([[1, 29, 1], [2, 5, 2]]);
	expect(places(29, 29, 5)).toEqual([[1, 29, 2], [3, 5, 1]]);
	expect(places(0, 0, 0)).toEqual([[1, 0, 3]]);
	expect(places(29, 12, 5, 5, 3)).toEqual([[1, 29, 1], [2, 12, 1], [3, 5, 2], [5, 3, 1]]);
});

test('a group names its own currency, and only leaders change the extras', async () => {
	const stars = { ...EXTRAS, currency: { name: 'stars', icon: '⭐' } };
	for (const [route, input] of [
		['POST /extras', stars],
		['POST /goal', { title: 'Zoo', icon: null, amount: 5 }],
		['POST /goal/remove', {}],
	] as const) {
		expect((await call(phone, route, input)).status).toBe(403);
	}
	await family.lead('POST /extras', stars);
	expect((await samNow()).fun.currency).toEqual({ name: 'stars', icon: '⭐' });
	for (const wrong of [{ currency: { name: '', icon: null } }, { currency: 'stars' }, { hasStreaks: 'yes' }]) {
		expect((await call(family.dad, 'POST /extras', { ...stars, ...wrong })).status).toBe(400);
	}
	expect((await call(family.dad, 'POST /goal', { title: 'Zoo', icon: null, amount: 0 })).status).toBe(400);
});

test('a remembered task forgets a person who left', async () => {
	await add({ title: 'Trash', reserved: sam.id });
	expect((await family.lead('GET /group')).lead.remembered[0]).toMatchObject({ title: 'Trash', reserved: sam.id });
	expect((await family.lead('POST /people/remove', { person: sam.id })).lead.remembered[0]).toMatchObject({ title: 'Trash', reserved: null });
});
