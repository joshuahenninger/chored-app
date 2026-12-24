import { afterEach, beforeEach, expect, test } from 'vitest';
import { sha256 } from '../shared/secrets.ts';
import { startFamily } from './family.ts';

let family: Awaited<ReturnType<typeof startFamily>>;
beforeEach(async () => {
	family = await startFamily();
});
afterEach(() => family.cloudflare.stop());

test('a leader downloads everything, without anything that lets someone in', async () => {
	const sam = await family.add('Sam');
	const phone = await family.connect(sam.id);
	await family.lead('POST /people/pin', { person: sam.id, pin: '2468' });
	const invite = await family.invite(sam.id);
	const jpeg = Buffer.from([0xff, 0xd8, 0xff, 1]).toString('base64');
	await family.call(family.dad, 'POST /pictures', { data: jpeg });
	const { tasks } = await family.lead('POST /tasks', { title: 'Dishes', icon: null, note: null, reward: 5, checked: false, due: null, minutes: null, reserved: null });
	for (const route of ['POST /tasks/claim', 'POST /tasks/done']) await family.call(phone, route, { task: tasks[0]?.id });

	expect((await family.call(phone, 'GET /export')).status).toBe(403);
	const { body } = await family.call(family.dad, 'GET /export');
	expect(body).toMatchObject({
		app: 'Chored',
		settings: { timeZone: 'America/Denver' },
		people: [{ name: 'Dad' }, { name: 'Sam', role: 'member' }],
		tasks: [{ title: 'Dishes', state: 'paid' }],
		coins: [{ person: sam.id, amount: 5, balance: 5 }],
		pictures: [{ bytes: `data:image/jpeg;base64,${jpeg}` }],
	});
	expect(body.history.at(-1)).toMatchObject({ what: 'task paid', person_name: 'Sam', details: { title: 'Dishes' } });
	expect(body.tasks[0].done_at).toMatch(/^\d{4}-\d\d-\d\dT/);

	const text = JSON.stringify(body);
	const hashes = await Promise.all([family.dad, phone, invite, 'leader-key', `${sam.id}:2468`].map(sha256));
	for (const secret of [family.dad, phone, invite, 'leader-key', ...hashes]) expect(text).not.toContain(secret);
});

test('every table is in the download, or is left out on purpose', async () => {
	const { body } = await family.call(family.dad, 'GET /export');
	expect(Object.keys(body).sort()).toEqual(
		['app', 'exported', 'settings', 'people', 'devices', 'tasks', 'templates', 'remembered', 'coins', 'items', 'tickets', 'goals', 'days', 'history', 'pictures'].sort(),
	);
});

test('people can connect one more device of their own, but not from a shared one', async () => {
	const sam = await family.add('Sam');
	const phone = await family.connect(sam.id);
	const { invite } = (await family.call(phone, 'POST /invites/mine')).body;
	const { secret } = (await family.call(invite, 'POST /join', { about: 'Home screen' })).body;
	expect((await family.call(secret, 'GET /group')).body).toMatchObject({ is: 'person', you: { name: 'Sam' } });
	const tablet = await family.connect(null);
	expect((await family.call(tablet, 'POST /invites/mine')).status).toBe(403);
	await family.call(tablet, 'POST /tap', { person: sam.id });
	expect((await family.call(tablet, 'POST /invites/mine')).status).toBe(403);
});
