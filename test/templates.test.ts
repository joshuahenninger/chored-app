import { afterEach, beforeEach, expect, test } from 'vitest';
import type { HistoryEntry, Person, Schedule } from '../shared/api.ts';
import { comingUp } from '../src/repeats.ts';
import { type Lead, startFamily } from './family.ts';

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

const EVERY_DAY: Schedule = { is: 'week', days: [0, 1, 2, 3, 4, 5, 6], every: 1, from: '2026-01-01', at: '00:00', due: null };
const DISHES = { title: 'Dishes', icon: '🍽️', note: null, reward: 5, checked: false, minutes: null, reserved: null, schedule: EVERY_DAY, missed: 'replace' };

const call = (secret: string, route: string, input?: object) => family.call(secret, route, input);
const now = () => family.lead('GET /group');
const history = async (secret = family.dad, query = ''): Promise<HistoryEntry[]> => (await call(secret, `GET /history${query}`)).body;
const aboutDishes = async () => (await history()).filter(({ title }) => title === 'Dishes');

/** Moves to one second past midnight, a number of days from today. */
const toDay = (days: number) => family.cloudflare.skipAhead(Math.floor(Date.now() / DAY) * DAY + days * DAY + 1000 - Date.now());

test('a repeating task shows up today, and replaces an unclaimed one the next day', async () => {
	const today = await family.lead('POST /templates', DISHES);
	expect(today.tasks).toMatchObject([{ title: 'Dishes', state: { is: 'open' } }]);
	expect(today.lead.templates).toMatchObject([{ title: 'Dishes', missed: 'replace' }]);
	await toDay(1);
	const tomorrow = await now();
	expect(tomorrow.tasks).toHaveLength(1);
	expect(tomorrow.tasks[0]?.id).not.toBe(today.tasks[0]?.id);
	expect(await aboutDishes()).toMatchObject([{ is: 'missed', icon: '🍽️', person: null, amount: 0 }, { is: 'repeatAdded', by: 'Dad' }]);
	expect(tomorrow.coins).toBe(0);
});

test('a task that someone claimed stays with them when the next one shows up', async () => {
	const { tasks } = await family.lead('POST /templates', DISHES);
	await call(phone, 'POST /tasks/claim', { task: tasks[0]?.id });
	await toDay(1);
	expect((await now()).tasks.map(({ state }) => state.is).sort()).toEqual(['claimed', 'open']);
	expect((await aboutDishes()).map(({ is }) => is)).toEqual(['claimed', 'repeatAdded']);
});

test('a template can let missed tasks add up', async () => {
	await family.lead('POST /templates', { ...DISHES, missed: 'add' });
	await toDay(1);
	await now();
	await toDay(3);
	expect((await now()).tasks).toHaveLength(4);
	expect((await aboutDishes()).map(({ is }) => is)).toEqual(['repeatAdded']);
});

test('a repeating task is coming up only while it is off the board', async () => {
	const soon = ({ lead, tasks }: Lead) => comingUp(lead.templates, tasks).map(({ title }) => title);
	await family.lead('POST /templates', { ...DISHES, title: 'Trash', schedule: { ...EVERY_DAY, days: [new Date().getUTCDay()] } });
	const { tasks } = await family.lead('POST /templates', { ...DISHES, checked: true });
	const task = tasks.find(({ title }) => title === 'Dishes')?.id;
	expect(tasks).toHaveLength(2);
	expect(soon(await now())).toEqual([]);
	await call(phone, 'POST /tasks/claim', { task });
	expect(soon(await now())).toEqual([]);
	await call(phone, 'POST /tasks/done', { task });
	expect(soon(await now())).toEqual([]);
	expect(soon(await family.lead('POST /tasks/approve', { task }))).toEqual(['Dishes']);
	await toDay(1);
	expect(soon(await now())).toEqual([]);
});

test('after a long silence only the latest one shows up', async () => {
	await family.lead('POST /templates', DISHES);
	await toDay(10);
	expect((await now()).tasks).toHaveLength(1);
	expect((await aboutDishes()).map(({ is }) => is)).toEqual(['missed', 'repeatAdded']);
});

test('a task shows up by itself while a phone is watching', async () => {
	// Puts the group's clock three seconds before a whole minute.
	await family.cloudflare.skipAhead((57 - new Date().getUTCSeconds()) * 1000);
	const nextMinute = new Date(Date.now() + (57 - new Date().getUTCSeconds()) * 1000 + 30_000).toISOString().slice(11, 16);
	const { tasks } = await family.lead('POST /templates', { ...DISHES, schedule: { ...EVERY_DAY, at: nextMinute } });
	expect(tasks).toEqual([]);
	const { views } = await family.watch(phone);
	await expect.poll(() => views.map(({ tasks }) => tasks.length), { timeout: 10_000 }).toEqual([0, 1]);
}, 15_000);

test('editing a template changes only the tasks after', async () => {
	const { tasks, lead } = await family.lead('POST /templates', DISHES);
	const template = lead.templates[0]?.id;
	await family.lead('POST /templates/edit', { ...DISHES, template, title: 'Dishes and pans', reward: 9 });
	expect((await now()).tasks).toEqual(tasks);
	await toDay(1);
	expect((await now()).tasks).toMatchObject([{ title: 'Dishes and pans', reward: 9 }]);
	await family.lead('POST /templates/remove', { template });
	await toDay(2);
	expect((await now()).tasks).toHaveLength(1);
	expect((await call(family.dad, 'POST /templates/edit', { ...DISHES, template })).status).toBe(409);
});

test('changing the time zone moves the next task', async () => {
	await family.lead('POST /templates', { ...DISHES, schedule: { ...EVERY_DAY, at: '12:00' } });
	const { lead } = await family.lead('POST /settings', { checked: true, reward: 5, timeZone: 'Asia/Tokyo' });
	expect(lead.templates[0]?.next.slice(11, 16)).toBe('03:00');
});

test('schedules are checked', async () => {
	const wrongs = [{ at: '7:00' }, { at: '24:00' }, { due: '00:00' }, { days: [] }, { days: [7] }, { every: 0 }, { every: 9 }, { from: 'today' }, { is: 'year' }, { is: 'month', day: 0 }, { is: 'month', day: 32 }];
	for (const wrong of wrongs) {
		expect([wrong, (await call(family.dad, 'POST /templates', { ...DISHES, schedule: { ...EVERY_DAY, ...wrong } })).status]).toEqual([wrong, 400]);
	}
	expect((await call(family.dad, 'POST /settings', { checked: true, reward: 5, timeZone: 'Mars/Base' })).status).toBe(400);
});

test('history keeps who did what, when, and for how much, as it was then', async () => {
	const { tasks } = await family.lead('POST /tasks', { ...DISHES, checked: true, due: null, reward: 8 });
	const task = tasks[0]?.id;
	await call(phone, 'POST /tasks/claim', { task });
	await family.cloudflare.skipAhead(HOUR);
	await call(phone, 'POST /tasks/done', { task });
	const doneAt = Date.now() + HOUR;
	await family.cloudflare.skipAhead(5 * HOUR);
	await family.lead('POST /tasks/approve', { task });
	await family.lead('POST /people/edit', { person: sam.id, name: 'Samuel', face: '1🐸', role: 'member' });

	const [, entry, claimed] = await history();
	expect(entry).toMatchObject({ title: 'Dishes', person: 'Sam', amount: 8, by: 'Dad', is: 'paid' });
	expect(Math.abs(Date.parse(entry?.at ?? '') - doneAt)).toBeLessThan(10_000);
	expect(claimed).toMatchObject({ title: 'Dishes', person: 'Sam', amount: 0, by: null, is: 'claimed' });

	await family.lead('POST /people/remove', { person: sam.id });
	expect(await history()).toEqual(expect.arrayContaining([entry, claimed]));
});

test('only leaders see the history, and it comes a page at a time', async () => {
	for (let i = 0; i < 26; i++) {
		const { tasks } = await family.lead('POST /tasks', { ...DISHES, title: `Task ${i}`, due: null });
		await call(phone, 'POST /tasks/claim', { task: tasks[0]?.id });
		await call(phone, 'POST /tasks/done', { task: tasks[0]?.id });
	}
	expect((await call(phone, 'GET /history')).status).toBe(403);
	const newest = await history();
	expect(newest).toHaveLength(50);
	expect(newest[0]).toMatchObject({ title: 'Task 25', by: null });
	const older = await history(family.dad, `?before=${newest.at(-1)?.id}`);
	const all = [...newest, ...older];
	expect(all.map(({ id }) => id)).toEqual([...new Set(all.map(({ id }) => id))].sort((one, other) => other - one));
	expect(all.filter(({ is }) => is === 'paid').map(({ title }) => title)).toEqual(Array.from({ length: 26 }, (_, i) => `Task ${25 - i}`));
	expect(older.at(-1)).toMatchObject({ is: 'personAdded', person: 'Dad' });
});
