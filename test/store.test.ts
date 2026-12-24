import { afterEach, beforeEach, expect, test } from 'vitest';
import { weekStart } from '../group/schedule.ts';
import type { HistoryEntry, Person } from '../shared/api.ts';
import { startFamily } from './family.ts';

const DAY = 86_400_000;
let family: Awaited<ReturnType<typeof startFamily>>;
let sam: Person;
let phone: string;

beforeEach(async () => {
	family = await startFamily();
	sam = await family.add('Sam');
	phone = await family.connect(sam.id);
});
afterEach(() => family.cloudflare.stop());

const MOVIE = { title: 'Pick the movie', icon: '🍿', note: null, price: 10, stock: null, weekly: null };

const call = (secret: string, route: string, input?: object) => family.call(secret, route, input);
const samNow = async () => (await call(phone, 'GET /group')).body;
const history = async (secret = family.dad): Promise<HistoryEntry[]> => (await call(secret, 'GET /history')).body;
const pay = (amount: number, note: string | null = null) => family.lead('POST /coins', { person: sam.id, amount, note });
const buy = (item: string, price = 10) => call(phone, 'POST /items/buy', { item, price });

async function stock(details: object = {}): Promise<string> {
	return (await family.lead('POST /items', { ...MOVIE, ...details })).store.at(-1)?.id ?? '';
}

test('a ticket is bought, asked for, declined, asked for again, and given', async () => {
	const item = await stock();
	await pay(15);
	const bought = (await buy(item)).body;
	expect(bought).toMatchObject({ coins: 5, tickets: [{ title: 'Pick the movie', icon: '🍿', paid: 10, isAsked: false, wasDeclined: false }] });
	const ticket = bought.tickets[0].id;
	expect((await family.lead('GET /group')).tickets).toEqual([]);

	await call(phone, 'POST /tickets/use', { ticket });
	expect((await family.lead('GET /group')).tickets).toMatchObject([{ person: sam.id, isAsked: true }]);
	await family.lead('POST /tickets/decline', { ticket });
	expect((await samNow()).tickets).toMatchObject([{ isAsked: false, wasDeclined: true }]);
	await call(phone, 'POST /tickets/use', { ticket });
	await family.lead('POST /tickets/give', { ticket });
	expect(await samNow()).toMatchObject({ coins: 5, tickets: [] });
	for (const route of ['POST /tickets/give', 'POST /tickets/refund']) expect((await call(family.dad, route, { ticket })).status).toBe(409);
});

test('a refund returns the coins and the item, once', async () => {
	const item = await stock({ stock: 1, weekly: 1 });
	await pay(10);
	const ticket = (await buy(item)).body.tickets[0].id;
	expect((await samNow()).store).toMatchObject([{ stock: 0, bought: 1 }]);
	const refunds = await Promise.all([1, 2, 3].map(() => call(family.dad, 'POST /tickets/refund', { ticket })));
	expect(refunds.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
	expect(await samNow()).toMatchObject({ coins: 10, tickets: [], store: [{ stock: 1, bought: 0 }] });
});

test('ten taps at once never spend coins that a person does not have', async () => {
	const item = await stock();
	await pay(25);
	const tries = await Promise.all(Array.from({ length: 10 }, () => buy(item)));
	expect(tries.filter(({ status }) => status === 200)).toHaveLength(2);
	expect(tries.find(({ status }) => status !== 200)).toEqual({ status: 409, body: { problem: { is: 'coins' } } });
	expect(await samNow()).toMatchObject({ coins: 5 });
	expect((await samNow()).tickets).toHaveLength(2);
});

test('two people cannot both buy the last one', async () => {
	const alex = await family.add('Alex');
	const alexsPhone = await family.connect(alex.id);
	const item = await stock({ stock: 1, price: 0 });
	const tries = await Promise.all([buy(item, 0), call(alexsPhone, 'POST /items/buy', { item, price: 0 })]);
	expect(tries.map(({ status }) => status).sort()).toEqual([200, 409]);
	expect(tries.find(({ status }) => status === 409)?.body).toEqual({ problem: { is: 'soldOut' } });
});

test('a weekly limit starts over on Sunday', async () => {
	const { timeZone } = (await family.lead('GET /group')).lead.settings;
	const sunday = weekStart(Date.now() + 8 * DAY, timeZone);
	// The middle of next week, so that the test never runs across a real Sunday.
	await family.cloudflare.skipAhead(sunday + 3 * DAY - Date.now());
	const item = await stock({ weekly: 1 });
	await pay(30);
	expect((await buy(item)).status).toBe(200);
	expect((await buy(item)).body).toEqual({ problem: { is: 'weekLimit' } });
	await family.cloudflare.skipAhead(weekStart(sunday + 8 * DAY, timeZone) + 60_000 - Date.now());
	expect((await buy(item)).status).toBe(200);
});

test('a week begins on Sunday at midnight, wherever the group is', () => {
	expect(new Date(weekStart(Date.parse('2026-12-24T12:00:00Z'), 'America/Denver')).toISOString()).toBe('2026-12-20T07:00:00.000Z');
	expect(new Date(weekStart(Date.parse('2026-12-26T12:00:00Z'), 'Pacific/Auckland')).toISOString()).toBe('2026-12-26T11:00:00.000Z');
	// The clocks go forward at two that morning.
	expect(new Date(weekStart(Date.parse('2027-03-14T20:00:00Z'), 'America/Denver')).toISOString()).toBe('2027-03-14T07:00:00.000Z');
});

test('a price that changed is not charged, and a sold ticket keeps what it was', async () => {
	const item = await stock();
	await pay(50);
	await buy(item);
	await family.lead('POST /items/edit', { ...MOVIE, item, title: 'Movie', price: 20 });
	expect((await buy(item)).body).toEqual({ problem: { is: 'changed' } });
	await family.lead('POST /items/remove', { item });
	expect((await buy(item, 20)).status).toBe(409);
	expect(await samNow()).toMatchObject({ coins: 40, store: [], tickets: [{ title: 'Pick the movie', paid: 10 }] });
	await family.lead('POST /tickets/refund', { ticket: (await samNow()).tickets[0].id });
	expect((await samNow()).coins).toBe(50);
});

test('a leader uses their own ticket without asking', async () => {
	const item = await stock({ price: 0 });
	const { tickets } = await family.lead('POST /items/buy', { item, price: 0 });
	expect((await family.lead('POST /tickets/use', { ticket: tickets[0]?.id })).tickets).toEqual([]);
});

test('members cannot stock the store, answer for a ticket, use someone else\'s, or give coins', async () => {
	const item = await stock({ price: 0 });
	const alexsPhone = await family.connect((await family.add('Alex')).id);
	const ticket = (await buy(item, 0)).body.tickets[0].id;
	expect((await call(alexsPhone, 'GET /group')).body.tickets).toEqual([]);
	expect((await call(alexsPhone, 'POST /tickets/use', { ticket })).status).toBe(409);
	for (const [route, input] of [
		['POST /items', MOVIE],
		['POST /items/edit', { ...MOVIE, item }],
		['POST /items/remove', { item }],
		['POST /tickets/give', { ticket }],
		['POST /tickets/decline', { ticket }],
		['POST /tickets/refund', { ticket }],
		['POST /coins', { person: sam.id, amount: 5, note: null }],
	] as const) {
		expect([route, (await call(phone, route, input)).status]).toEqual([route, 403]);
	}
});

test('a leader cannot take more coins than a person has', async () => {
	await pay(5);
	expect((await call(family.dad, 'POST /coins', { person: sam.id, amount: -6, note: null })).body).toEqual({ problem: { is: 'coins' } });
	expect((await pay(-5)).lead.coins[sam.id]).toBe(0);
});

test('history shows purchases, tickets and gifts to the person and to leaders', async () => {
	const item = await stock();
	await pay(20, 'Great report card');
	const ticket = (await buy(item)).body.tickets[0].id;
	await call(phone, 'POST /tickets/use', { ticket });
	await family.lead('POST /tickets/give', { ticket });
	const other = (await buy(item)).body.tickets[0].id;
	await family.lead('POST /tickets/refund', { ticket: other });

	const entries = await history(phone);
	expect(entries.map(({ is, title, by, amount }) => [is, title, by, amount])).toEqual([
		['refunded', 'Pick the movie', 'Dad', 10],
		['bought', 'Pick the movie', null, -10],
		['given', 'Pick the movie', 'Dad', 0],
		['bought', 'Pick the movie', null, -10],
		['adjusted', 'Great report card', 'Dad', 20],
	]);
	expect(await history()).toEqual(entries);
});

test('a removed person\'s ticket leaves the leaders\' list', async () => {
	const item = await stock({ price: 0 });
	const ticket = (await buy(item, 0)).body.tickets[0].id;
	await call(phone, 'POST /tickets/use', { ticket });
	expect((await family.lead('POST /people/remove', { person: sam.id })).tickets).toEqual([]);
});

test('item details are checked', async () => {
	for (const wrong of [{ title: '' }, { icon: 'movie' }, { price: -1 }, { price: 1.5 }, { stock: -1 }, { weekly: 0 }]) {
		expect([wrong, (await call(family.dad, 'POST /items', { ...MOVIE, ...wrong })).status]).toEqual([wrong, 400]);
	}
	for (const amount of [0, 1.5, '5']) expect((await call(family.dad, 'POST /coins', { person: sam.id, amount, note: null })).status).toBe(400);
});
