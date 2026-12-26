import { afterEach, beforeEach, expect, test } from 'vitest';
import { sha256 } from '../shared/secrets.ts';
import { startFamily } from './family.ts';

const MINUTE = 60_000;
let family: Awaited<ReturnType<typeof startFamily>>;
let { cloudflare, call, dad, lead, invite, add, connect, givePin }: typeof family = {} as typeof family;

beforeEach(async () => {
	family = await startFamily();
	({ cloudflare, call, dad, lead, invite, add, connect, givePin } = family);
});
afterEach(() => cloudflare.stop());

test('the leader key makes one leader and then stops working', async () => {
	expect(await lead('GET /group')).toMatchObject({
		is: 'person',
		isShared: false,
		you: { name: 'Dad', role: 'leader', hasPin: false },
		lead: { devices: [{ about: 'Laptop', isThis: true }] },
	});
	expect(await call('leader-key', 'GET /group')).toEqual({ status: 401, body: { problem: { is: 'key' } } });
});

test('one leader key used many times at once makes one leader', async () => {
	await cloudflare.install(await sha256('again'));
	const claims = await Promise.all(['A', 'B', 'C', 'D'].map((name) => call('again', 'POST /claim', { name, face: '0🦊', about: 'x', timeZone: 'UTC' })));
	expect(claims.map(({ status }) => status).sort()).toEqual([200, 401, 401, 401]);
	expect((await lead('GET /group')).people).toHaveLength(2);
});

test('setting up again lets a leader back in and leaves everyone connected', async () => {
	const sam = await add('Sam');
	const phone = await connect(sam.id);
	await cloudflare.install(await sha256('second-key'));
	const { body } = await call('second-key', 'GET /group');
	expect(body).toMatchObject({ is: 'setup', leaders: [{ name: 'Dad' }] });
	expect((await call('second-key', 'POST /claim', { person: sam.id, about: 'x', timeZone: 'UTC' })).status).toBe(403);
	const { secret } = (await call('second-key', 'POST /claim', { person: body.leaders[0].id, about: 'New phone', timeZone: 'UTC' })).body;
	expect((await call(secret, 'GET /group')).body).toMatchObject({ you: { name: 'Dad' }, people: [{ name: 'Dad' }, { name: 'Sam' }] });
	expect((await call(phone, 'GET /group')).status).toBe(200);
	expect((await call(dad, 'GET /group')).status).toBe(200);
});

test('an invite signs one person in on one device', async () => {
	const sam = await add('Sam');
	const link = await invite(sam.id);
	expect((await call(link, 'GET /invite')).body).toEqual({ person: sam });
	const joins = await Promise.all([1, 2, 3].map(() => call(link, 'POST /join', { about: 'Phone' })));
	expect(joins.map(({ status }) => status).sort()).toEqual([200, 401, 401]);
	const joined = joins.find(({ status }) => status === 200);
	expect((await call(joined?.body.secret, 'GET /group')).body).toMatchObject({ is: 'person', you: { name: 'Sam', role: 'member' } });
});

test('an invite lasts a day', async () => {
	const sam = await add('Sam');
	const link = await invite(sam.id);
	await cloudflare.skipAhead(23 * 60 * MINUTE);
	expect((await call(link, 'GET /invite')).status).toBe(200);
	await cloudflare.skipAhead(25 * 60 * MINUTE);
	expect((await call(link, 'POST /join', { about: 'Phone' })).status).toBe(401);
});

test('only a leader can use what is for leaders', async () => {
	const sam = await add('Sam');
	const phone = await connect(sam.id);
	const tablet = await connect(null);
	const link = await invite(sam.id);
	await cloudflare.install(await sha256('unused-key'));
	expect((await call(phone, 'GET /group')).body).not.toHaveProperty('lead');

	const { tasks } = await lead('POST /tasks', { title: 'Dishes', icon: null, note: null, reward: 5, checked: true, due: null, minutes: null, reserved: null });
	const task = tasks[0]?.id;
	const before = await lead('GET /group');
	const forLeaders: [string, object][] = [
		['POST /settings', { checked: false, reward: 1, timeZone: 'UTC' }],
		['POST /templates', { ...tasks[0], schedule: { is: 'month', day: 1, at: '07:00', due: null }, missed: 'add' }],
		['POST /tasks', { ...tasks[0], title: 'More' }],
		['POST /tasks/edit', { ...tasks[0], task, reward: 500 }],
		['POST /tasks/assign', { task, person: sam.id }],
		['POST /tasks/assign', { task, person: null }],
		['POST /tasks/remove', { task }],
		['POST /people', { name: 'Eve', face: '0🦊', role: 'leader' }],
		['POST /people/edit', { person: sam.id, name: 'Sam', face: '1🐸', role: 'leader' }],
		['POST /people/pin', { person: before.you.id, pin: '1111' }],
		['POST /invites', { person: before.you.id }],
		['POST /people/remove', { person: sam.id }],
		['POST /devices/disconnect', { device: before.lead.devices.at(-1)?.id }],
	];
	for (const [route, input] of forLeaders) {
		for (const secret of [phone, tablet, link, 'unused-key']) expect([route, (await call(secret, route, input)).status]).toEqual([route, 403]);
		for (const secret of ['made-up', undefined]) expect([route, (await call(secret, route, input)).status]).toEqual([route, 401]);
	}
	expect(await lead('GET /group')).toEqual(before);
	for (const [route, input] of forLeaders) expect([route, (await call(dad, route, input)).status]).toEqual([route, 200]);
});

test('people tap their face on a shared device, which goes back to the faces after five quiet minutes', async () => {
	const sam = await add('Sam');
	const tablet = await connect(null);
	expect((await call(tablet, 'GET /group')).body).toMatchObject({ is: 'faces', people: [{ name: 'Dad' }, { name: 'Sam' }] });
	expect((await call(tablet, 'POST /tap', { person: sam.id })).body).toMatchObject({ is: 'person', isShared: true, you: { name: 'Sam' } });
	expect((await call(tablet, 'POST /pin', { pin: '1111' })).status).toBe(403);
	expect((await call(tablet, 'POST /leave')).body.is).toBe('faces');

	await call(tablet, 'POST /tap', { person: sam.id });
	await cloudflare.skipAhead(4 * MINUTE);
	expect((await call(tablet, 'GET /group')).body.is).toBe('person');
	await cloudflare.skipAhead(8 * MINUTE);
	expect((await call(tablet, 'GET /group')).body.is).toBe('person');
	await cloudflare.skipAhead(14 * MINUTE);
	expect((await call(tablet, 'GET /group')).body.is).toBe('faces');
});

test('a leader needs a PIN on a shared device', async () => {
	const tablet = await connect(null);
	const { you } = await lead('GET /group');
	expect(await call(tablet, 'POST /tap', { person: you.id })).toEqual({ status: 403, body: { problem: { is: 'needsPin' } } });
	await lead('POST /pin', { pin: '2468' });
	expect((await call(tablet, 'POST /tap', { person: you.id })).body).toEqual({ problem: { is: 'wrongPin' } });
	expect((await call(tablet, 'POST /tap', { person: you.id, pin: '2468' })).body).toMatchObject({ you: { name: 'Dad' }, lead: { devices: [{}, {}] } });
	await lead('POST /pin', { pin: null, yourPin: '2468' });
	expect((await call(tablet, 'GET /group')).body.is).toBe('faces');
});

test('a member who is open on a shared device does not become a leader there without a PIN', async () => {
	const sam = await add('Sam');
	const tablet = await connect(null);
	await call(tablet, 'POST /tap', { person: sam.id });
	await lead('POST /people/edit', { person: sam.id, name: 'Sam', face: '1🐸', role: 'leader' });
	expect((await call(tablet, 'GET /group')).body.is).toBe('faces');
});

test('someone who signs out leaves their device to everyone, and their PIN makes it theirs again', async () => {
	const sam = await add('Sam');
	const { you } = await lead('GET /group');
	expect(await call(dad, 'POST /sign-out')).toEqual({ status: 403, body: { problem: { is: 'needsPin' } } });
	await lead('POST /pin', { pin: '2468' });
	expect((await call(dad, 'POST /sign-out')).body).toMatchObject({ is: 'faces', people: [{ name: 'Dad' }, { name: 'Sam' }] });
	expect((await call(dad, 'POST /people', { name: 'Kim', face: '1🐸', role: 'member' })).status).toBe(403);

	expect((await call(dad, 'POST /tap', { person: sam.id })).body).toMatchObject({ is: 'person', isShared: true, canSignOut: false, you: { name: 'Sam' } });
	await cloudflare.skipAhead(6 * MINUTE);
	expect((await call(dad, 'GET /group')).body.is).toBe('faces');

	expect((await call(dad, 'POST /tap', { person: you.id, pin: '1111' })).body).toEqual({ problem: { is: 'wrongPin' } });
	expect((await call(dad, 'POST /tap', { person: you.id, pin: '2468' })).body).toMatchObject({ isShared: false, canSignOut: true, you: { name: 'Dad' } });
	await cloudflare.skipAhead(24 * 60 * MINUTE);
	expect((await call(dad, 'GET /group')).body).toMatchObject({ is: 'person', you: { name: 'Dad' } });
});

test('leaders and members take turns on a device that its owner signed out of', async () => {
	const [mom, sam, kim] = [await add('Mom', 'leader'), await add('Sam'), await add('Kim')];
	await givePin(mom.id, '1357');
	await givePin(sam.id, '8642');
	await call(dad, 'POST /sign-out');
	for (const [person, pin, role] of [[mom, '1357', 'leader'], [sam, '8642', 'member'], [kim, undefined, 'member'], [mom, '1357', 'leader']] as const) {
		expect((await call(dad, 'POST /tap', { person: person.id, ...(pin && { pin }) })).body).toMatchObject({ isShared: true, you: { name: person.name, role } });
		expect((await call(dad, 'POST /leave')).body.is).toBe('faces');
	}
});

test('someone who borrows a device can do nothing that is for its owner', async () => {
	const sam = await add('Sam');
	const address = cloudflare.push.subscribe((await call(dad, 'GET /push/key')).body.key);
	await call(dad, 'POST /push', address);
	await lead('POST /pin', { pin: '2468' });
	await call(dad, 'POST /sign-out');
	expect((await call(dad, 'POST /tap', { person: sam.id })).body.push).toBe(null);
	const routes: [string, object?][] = [['POST /pin', { pin: '1111' }], ['POST /push', address], ['POST /push/off'], ['POST /invites/mine'], ['POST /sign-out']];
	for (const [route, input] of routes) expect([route, (await call(dad, route, input)).status]).toEqual([route, 403]);
	expect((await call(dad, 'POST /leave')).body).toMatchObject({ is: 'faces', people: [{ name: 'Dad', hasPin: true }, { name: 'Sam', hasPin: false }] });
});

test('a shared device belongs to nobody, so nobody signs out of it', async () => {
	const sam = await add('Sam');
	const tablet = await connect(null);
	await givePin(sam.id, '1357');
	await call(tablet, 'POST /tap', { person: sam.id, pin: '1357' });
	expect((await call(tablet, 'POST /sign-out')).status).toBe(403);
});

test('five wrong PINs make even the right one wait', async () => {
	const sam = await add('Sam');
	const tablet = await connect(null);
	await givePin(sam.id, '1357');
	const guess = (pin: string) => call(tablet, 'POST /tap', { person: sam.id, pin });
	const many = await Promise.all(Array.from({ length: 5 }, () => guess('0000')));
	expect(many.map(({ status }) => status).sort()).toEqual([403, 403, 403, 403, 429]);
	expect((await guess('1357')).status).toBe(429);

	await cloudflare.skipAhead(1.1 * MINUTE);
	expect((await guess('0000')).status).toBe(429);
	await cloudflare.skipAhead(2.3 * MINUTE);
	expect((await guess('1357')).status).toBe(429);
	await cloudflare.skipAhead(3.3 * MINUTE);
	expect((await guess('1357')).status).toBe(200);
});

test('a leader can reset a PIN that is waiting', async () => {
	const sam = await add('Sam');
	const tablet = await connect(null);
	await givePin(sam.id, '1357');
	for (let i = 0; i < 5; i++) await call(tablet, 'POST /tap', { person: sam.id, pin: '0000' });
	await givePin(sam.id, '8642');
	expect((await call(tablet, 'POST /tap', { person: sam.id, pin: '1357' })).body.problem.is).toBe('wrongPin');
	expect((await call(tablet, 'POST /tap', { person: sam.id, pin: '8642' })).status).toBe(200);
});

test('someone with a PIN needs it to change or remove it', async () => {
	const sam = await add('Sam');
	const [phone, tablet] = [await connect(sam.id), await connect(null)];
	const signIn = async (pin: string) => {
		const { status } = await call(tablet, 'POST /tap', { person: sam.id, pin });
		await call(tablet, 'POST /leave');
		return status;
	};
	expect((await call(phone, 'GET /group')).body.guardsPins).toBe(true);
	expect((await call(phone, 'POST /pin', { pin: '1357' })).body).toMatchObject({ you: { hasPin: true } });
	for (const pin of ['8642', null]) {
		for (const wrong of [{}, { yourPin: '0000' }]) expect((await call(phone, 'POST /pin', { pin, ...wrong })).body).toEqual({ problem: { is: 'wrongPin' } });
	}
	expect((await call(phone, 'POST /pin', { pin: '8642', yourPin: '13' })).status).toBe(400);
	expect(await signIn('1357')).toBe(200);

	expect((await call(phone, 'POST /pin', { pin: '8642', yourPin: '1357' })).status).toBe(200);
	expect([await signIn('1357'), await signIn('8642')]).toEqual([403, 200]);
	expect((await call(phone, 'POST /pin', { pin: null, yourPin: '8642' })).body).toMatchObject({ you: { hasPin: false } });
});

test("a leader needs their own PIN to change someone else's", async () => {
	const [mom, sam] = [await add('Mom', 'leader'), await add('Sam')];
	const tablet = await connect(null);
	const change = async (person: string, input: object, secret = dad) => (await call(secret, 'POST /people/pin', { person, ...input })).body.problem;
	const signIn = async (person: string, pin: string) => {
		const { status } = await call(tablet, 'POST /tap', { person, pin });
		await call(tablet, 'POST /leave');
		return status;
	};
	expect(await change(sam.id, { pin: '1357' })).toEqual({ is: 'needsPin' });
	expect(await change(sam.id, { pin: '1357', yourPin: '2468' })).toEqual({ is: 'needsPin' });
	await lead('POST /pin', { pin: '2468' });
	for (const person of [mom.id, sam.id]) {
		expect(await change(person, { pin: '1357' })).toEqual({ is: 'wrongPin' });
		expect(await change(person, { pin: '1357', yourPin: '2468' })).toBeUndefined();
		expect(await signIn(person, '1357')).toBe(200);
		// What they need is their own PIN, and not the one they are changing.
		for (const pin of ['8642', null]) expect(await change(person, { pin, yourPin: '1357' })).toEqual({ is: 'wrongPin' });
		expect(await signIn(person, '1357')).toBe(200);
	}
	expect(await change(sam.id, { pin: null, yourPin: '2468' })).toBeUndefined();

	// On a shared device they change their own the same way.
	await call(tablet, 'POST /tap', { person: mom.id, pin: '1357' });
	expect(await change(mom.id, { pin: '8642' }, tablet)).toEqual({ is: 'wrongPin' });
	expect(await change(mom.id, { pin: '8642', yourPin: '1357' }, tablet)).toBeUndefined();
	expect(await signIn(mom.id, '8642')).toBe(200);
});

test('a leader with a PIN needs it to make someone else a leader', async () => {
	const sam = await add('Sam');
	const roles = async () => (await lead('GET /group')).people.map(({ name, role }) => [name, role]);
	const ways: [string, object][] = [
		['POST /people/edit', { person: sam.id, name: 'Sam', face: '1🐸', role: 'leader' }],
		['POST /people', { name: 'Mom', face: '1🐸', role: 'leader' }],
	];
	await lead('POST /pin', { pin: '2468' });
	for (const [route, input] of ways) {
		for (const wrong of [{}, { yourPin: '0000' }]) expect((await call(dad, route, { ...input, ...wrong })).body).toEqual({ problem: { is: 'wrongPin' } });
	}
	expect(await roles()).toEqual([['Dad', 'leader'], ['Sam', 'member']]);
	for (const [route, input] of ways) expect((await call(dad, route, { ...input, yourPin: '2468' })).status).toBe(200);
	expect(await roles()).toEqual([['Dad', 'leader'], ['Sam', 'leader'], ['Mom', 'leader']]);

	// Everything else about a person stays as easy as it was.
	const edits = [{ name: 'Sammy', role: 'leader' }, { name: 'Sam', role: 'member' }, { name: 'Sammy', role: 'member' }];
	for (const edit of edits) expect((await call(dad, 'POST /people/edit', { person: sam.id, face: '1🐸', ...edit })).status).toBe(200);
	expect((await call(dad, 'POST /people', { name: 'Kim', face: '1🐸', role: 'member' })).status).toBe(200);
});

test('wrong guesses at a PIN count the same wherever they are made', async () => {
	const sam = await add('Sam');
	const [phone, tablet] = [await connect(sam.id), await connect(null)];
	await call(phone, 'POST /pin', { pin: '1357' });
	for (let i = 0; i < 2; i++) await call(tablet, 'POST /tap', { person: sam.id, pin: '0000' });
	const guess = (yourPin: string) => call(phone, 'POST /pin', { pin: '8642', yourPin });
	const many = await Promise.all(Array.from({ length: 3 }, () => guess('0000')));
	expect(many.map(({ status }) => status).sort()).toEqual([403, 403, 429]);
	expect((await guess('1357')).status).toBe(429);
	expect((await call(tablet, 'POST /tap', { person: sam.id, pin: '1357' })).status).toBe(429);
	await cloudflare.skipAhead(1.1 * MINUTE);
	expect((await guess('1357')).status).toBe(200);
});

test('setting up again gets a leader past a PIN they forgot, and an update leaves it alone', async () => {
	const sam = await add('Sam');
	const [phone, tablet] = [await connect(sam.id), await connect(null)];
	await call(phone, 'POST /pin', { pin: '1357' });
	const { you } = await lead('POST /pin', { pin: '2468' });
	await call(tablet, 'POST /tap', { person: you.id, pin: '2468' });
	await cloudflare.install(await sha256('second-key'));
	expect((await call(tablet, 'GET /group')).body).toMatchObject({ is: 'person', you: { name: 'Dad', hasPin: true } });

	const { secret } = (await call('second-key', 'POST /claim', { person: you.id, about: 'New phone', timeZone: 'UTC' })).body;
	expect((await call(tablet, 'GET /group')).body).toMatchObject({ is: 'faces', people: [{ name: 'Dad', hasPin: false }, { name: 'Sam', hasPin: true }] });
	expect((await call(secret, 'POST /pin', { pin: '9753' })).body).toMatchObject({ you: { name: 'Dad', hasPin: true } });
	expect((await call(tablet, 'POST /tap', { person: you.id, pin: '9753' })).status).toBe(200);
});

test('a disconnected device is out at once', async () => {
	const sam = await add('Sam');
	const phone = await connect(sam.id);
	const { devices } = (await lead('GET /group')).lead;
	const device = devices.find(({ person }) => person === sam.id)?.id;
	expect((await lead('POST /devices/disconnect', { device })).lead.devices).toHaveLength(1);
	expect((await call(phone, 'GET /group')).status).toBe(401);
});

test('a group always keeps a leader', async () => {
	const { you } = await lead('GET /group');
	const stepDown = { person: you.id, name: 'Dad', face: '0🦊', role: 'member' };
	expect((await call(dad, 'POST /people/edit', stepDown)).body).toEqual({ problem: { is: 'lastLeader' } });
	await add('Mom', 'leader');
	const after = (await call(dad, 'POST /people/edit', stepDown)).body;
	expect(after).toMatchObject({ you: { role: 'member' } });
	expect(after).not.toHaveProperty('lead');
});

test('names, faces, roles and PINs are checked', async () => {
	for (const wrong of [{ name: ' ' }, { name: 'x'.repeat(31) }, { name: 5 }, { face: '1' }, { face: '1234' }, { face: '🦊' }, { role: 'owner' }]) {
		expect((await call(dad, 'POST /people', { name: 'Sam', face: '1🐸', role: 'member', ...wrong })).status).toBe(400);
	}
	expect((await call(dad, 'POST /pin', { pin: '123' })).status).toBe(400);
	expect((await call(dad, 'POST /invites', { person: 'nobody' })).status).toBe(400);
	expect((await lead('GET /group')).people).toHaveLength(1);
});

test('removing a person disconnects them and frees what they had', async () => {
	const sam = await add('Sam');
	const phone = await connect(sam.id);
	const link = await invite(sam.id);
	const { tasks } = await lead('POST /tasks', { title: 'Dishes', icon: null, note: null, reward: 5, checked: true, due: null, minutes: null, reserved: sam.id });
	await call(phone, 'POST /tasks/claim', { task: tasks[0]?.id });
	const after = await lead('POST /people/remove', { person: sam.id });
	expect(after.people.map(({ name }) => name)).toEqual(['Dad']);
	expect(after.tasks).toMatchObject([{ state: { is: 'open' }, reserved: null }]);
	expect((await call(phone, 'GET /group')).status).toBe(401);
	expect((await call(link, 'GET /invite')).status).toBe(401);
	expect((await call(dad, 'POST /people/remove', { person: after.you.id })).status).toBe(409);
});
