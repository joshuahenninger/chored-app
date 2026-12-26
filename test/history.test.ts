import { afterEach, beforeEach, expect, test } from 'vitest';
import type { HistoryEntry, Person } from '../shared/api.ts';
import { DADS_PIN, startFamily } from './family.ts';

let family: Awaited<ReturnType<typeof startFamily>>;
let sam: Person;
beforeEach(async () => {
	family = await startFamily();
	sam = await family.add('Sam');
});
afterEach(() => family.cloudflare.stop());

const history = async (): Promise<HistoryEntry[]> => (await family.call(family.dad, 'GET /history')).body;
/** Does something, and returns what the history says about it, oldest first. */
async function during(run: () => Promise<unknown>): Promise<HistoryEntry[]> {
	const last = (await history())[0]?.id ?? 0;
	await run();
	return (await history()).filter(({ id }) => id > last).reverse();
}

const DISHES = { title: 'Dishes', icon: '🍽️', note: null, reward: 5, golden: false, checked: true, due: null, minutes: null, reserved: null };
const EVERY_DAY = { schedule: { is: 'week', days: [0, 1, 2, 3, 4, 5, 6], every: 1, from: '2026-01-01', at: '00:00', due: null }, missed: 'replace' };
const MOVIE = { title: 'Movie night', icon: '🍿', note: null, price: 10, stock: null, weekly: null };

test('a changed or deleted task shows what it was and what it paid', async () => {
	const entries = await during(async () => {
		const task = (await family.lead('POST /tasks', DISHES)).tasks[0]?.id;
		await family.lead('POST /tasks/edit', { ...DISHES, task, title: 'Plates', reward: 50 });
		await family.lead('POST /tasks/edit', { ...DISHES, task, title: 'Plates', reward: 50, golden: true });
		await family.lead('POST /tasks/edit', { ...DISHES, task, title: 'Plates', reward: 50, golden: true, note: 'All of them' });
		await family.lead('POST /tasks/remove', { task });
	});
	expect(entries).toMatchObject([
		{ is: 'added', title: 'Dishes', by: 'Dad', was: null, worth: { now: 5, before: null } },
		{ is: 'edited', title: 'Plates', by: 'Dad', was: 'Dishes', worth: { now: 50, before: 5 } },
		{ is: 'edited', title: 'Plates', was: null, worth: { now: 100, before: 50 } },
		{ is: 'edited', title: 'Plates', was: null, worth: { now: 100, before: null } },
		{ is: 'deleted', title: 'Plates', icon: '🍽️', by: 'Dad', worth: { now: 100, before: null } },
	]);
});

test('repeating tasks, store items and goals show the same', async () => {
	const entries = await during(async () => {
		const template = (await family.lead('POST /templates', { ...DISHES, ...EVERY_DAY })).lead.templates[0]?.id;
		await family.lead('POST /templates/edit', { ...DISHES, ...EVERY_DAY, template, reward: 8 });
		await family.lead('POST /templates/remove', { template });
		const item = (await family.lead('POST /items', MOVIE)).store[0]?.id;
		await family.lead('POST /items/edit', { ...MOVIE, item, title: 'Film night', price: 1 });
		await family.lead('POST /items/remove', { item });
		await family.lead('POST /goal', { title: 'Zoo', icon: '🦁', amount: 100 });
		await family.lead('POST /goal', { title: 'Zoo', icon: '🦁', amount: 10 });
		await family.lead('POST /goal/remove');
	});
	expect(entries.map(({ is, title, icon, by, was, worth }) => [is, title, icon, by, was, worth?.before, worth?.now])).toEqual([
		['repeatAdded', 'Dishes', '🍽️', 'Dad', null, null, 5],
		['repeatEdited', 'Dishes', '🍽️', 'Dad', null, 5, 8],
		['repeatDeleted', 'Dishes', '🍽️', 'Dad', null, null, 8],
		['itemAdded', 'Movie night', '🍿', 'Dad', null, null, 10],
		['itemEdited', 'Film night', '🍿', 'Dad', 'Movie night', 10, 1],
		['itemDeleted', 'Film night', '🍿', 'Dad', null, null, 1],
		['goalSet', 'Zoo', '🦁', 'Dad', null, null, 100],
		['goalEdited', 'Zoo', '🦁', 'Dad', null, 100, 10],
		['goalEnded', 'Zoo', '🦁', 'Dad', null, null, 10],
	]);
});

test('changes to people show who became a leader, and whose PIN changed but never the PIN', async () => {
	const edit = (name: string, role: string, more = {}) => family.lead('POST /people/edit', { person: sam.id, name, face: '1🐸', role, ...more });
	const entries = await during(async () => {
		await family.lead('POST /pin', { pin: DADS_PIN });
		await family.lead('POST /people/pin', { person: sam.id, pin: '1357', yourPin: DADS_PIN });
		await edit('Samuel', 'member');
		await edit('Samuel', 'leader', { yourPin: DADS_PIN });
		await edit('Sam', 'member');
		await family.lead('POST /people/pin', { person: sam.id, pin: null, yourPin: DADS_PIN });
		await family.lead('POST /people/remove', { person: sam.id });
	});
	expect(entries.map(({ is, person, by, was }) => [is, person, by, was])).toEqual([
		['pinSet', 'Dad', null, null],
		['pinSet', 'Sam', 'Dad', null],
		['personEdited', 'Samuel', 'Dad', 'Sam'],
		['madeLeader', 'Samuel', 'Dad', null],
		['madeMember', 'Sam', 'Dad', 'Samuel'],
		['pinRemoved', 'Sam', 'Dad', null],
		['personRemoved', 'Sam', 'Dad', null],
	]);
	expect(JSON.stringify(entries)).not.toMatch(/1357|2468/);
});

test('invites, devices, settings and extras show up too', async () => {
	const entries = await during(async () => {
		const phone = await family.connect(sam.id);
		await family.connect(null);
		await family.call(phone, 'POST /invites/mine');
		const device = (await family.lead('GET /group')).lead.devices.find(({ person }) => person === sam.id)?.id;
		await family.lead('POST /devices/disconnect', { device });
		await family.lead('POST /settings', { checked: false, reward: 5, timeZone: 'UTC' });
		await family.lead('POST /extras', { ...(await family.lead('GET /group')).lead.extras, hasStreaks: false });
	});
	expect(entries.map(({ is, title, person, by }) => [is, title, person, by])).toEqual([
		['invited', null, 'Sam', 'Dad'],
		['connected', 'Phone', 'Sam', null],
		['invited', null, null, 'Dad'],
		['connected', 'Phone', null, null],
		['invited', null, 'Sam', null],
		['disconnected', 'Phone', 'Sam', 'Dad'],
		['settings', null, null, 'Dad'],
		['extras', null, null, 'Dad'],
	]);
});

test('what shows up some other way is left out', async () => {
	const phone = await family.connect(sam.id);
	const entries = await during(async () => {
		await family.call(phone, 'POST /tasks/suggest', { title: 'Wash the car', note: null });
		const suggested = (await family.lead('GET /group')).tasks[0]?.id;
		await family.lead('POST /tasks/edit', { ...DISHES, title: 'Wash the car', task: suggested });
		await family.call(phone, 'POST /tasks/claim', { task: suggested });
		await family.call(phone, 'POST /tasks/done', { task: suggested });
		await family.lead('POST /tasks/send-back', { task: suggested, note: 'The windows too' });
		await family.lead('POST /templates', { ...DISHES, ...EVERY_DAY });
	});
	expect(entries.map(({ is, title, person, by }) => [is, title, person, by])).toEqual([
		['suggested', 'Wash the car', 'Sam', null],
		['added', 'Wash the car', 'Sam', 'Dad'],
		['claimed', 'Wash the car', 'Sam', null],
		['sentBack', 'Wash the car', 'Sam', 'Dad'],
		['repeatAdded', 'Dishes', null, 'Dad'],
	]);
});
