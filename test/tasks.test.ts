import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Person, Task } from '../shared/api.ts';
import { startFamily } from './family.ts';

const MINUTE = 60_000;
let family: Awaited<ReturnType<typeof startFamily>>;
let sam: Person;
let alex: Person;
let samsPhone: string;
let alexsPhone: string;

beforeEach(async () => {
	family = await startFamily();
	sam = await family.add('Sam');
	alex = await family.add('Alex');
	samsPhone = await family.connect(sam.id);
	alexsPhone = await family.connect(alex.id);
});
afterEach(() => family.cloudflare.stop());

const DISHES = { title: 'Dishes', icon: null, note: null, reward: 5, checked: true, due: null, minutes: null, reserved: null };

async function add(details: Partial<Task> = {}): Promise<string> {
	const { tasks } = await family.lead('POST /tasks', { ...DISHES, ...details });
	return tasks.at(-1)?.id ?? '';
}

const call = (secret: string, route: string, input?: object) => family.call(secret, route, input);
const taskNow = async () => (await family.lead('GET /group')).tasks[0]?.state;

test('a checked task pays when a leader approves it, once', async () => {
	const task = await add();
	expect((await call(samsPhone, 'POST /tasks/claim', { task })).body.tasks).toMatchObject([{ title: 'Dishes', state: { is: 'claimed', by: sam.id } }]);
	expect((await call(samsPhone, 'POST /tasks/done', { task })).body).toMatchObject({ coins: 0, tasks: [{ state: { is: 'done', by: sam.id } }] });
	expect((await call(samsPhone, 'POST /tasks/approve', { task })).status).toBe(403);
	const approvals = await Promise.all([1, 2, 3].map(() => call(family.dad, 'POST /tasks/approve', { task })));
	expect(approvals.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
	expect((await call(samsPhone, 'GET /group')).body).toMatchObject({ coins: 5, tasks: [] });
	expect((await family.lead('GET /group')).lead.coins).toMatchObject({ [sam.id]: 5, [alex.id]: 0 });
});

test('a task that nobody checks pays at once', async () => {
	const task = await add({ checked: false, reward: 7 });
	await call(samsPhone, 'POST /tasks/claim', { task });
	expect((await call(samsPhone, 'POST /tasks/done', { task })).body).toMatchObject({ coins: 7, tasks: [] });
	expect((await call(samsPhone, 'POST /tasks/done', { task })).status).toBe(409);
});

test('a leader is paid for their own task without checking it', async () => {
	const task = await add();
	await call(family.dad, 'POST /tasks/claim', { task });
	expect((await call(family.dad, 'POST /tasks/done', { task })).body.coins).toBe(5);
});

test('two phones claiming twenty tasks at once each win or hear who did', async () => {
	for (let round = 0; round < 20; round++) {
		const task = await add();
		const tries = await Promise.all([call(samsPhone, 'POST /tasks/claim', { task }), call(alexsPhone, 'POST /tasks/claim', { task })]);
		expect(tries.map(({ status }) => status).sort()).toEqual([200, 409]);
		const samWon = tries[0]?.status === 200;
		expect(tries[samWon ? 1 : 0]?.body).toEqual({ problem: { is: 'taken', by: samWon ? 'Sam' : 'Alex' } });
	}
});

test('sending a task back returns it to the person with a note', async () => {
	const task = await add();
	await call(samsPhone, 'POST /tasks/claim', { task });
	await call(samsPhone, 'POST /tasks/done', { task });
	await call(family.dad, 'POST /tasks/send-back', { task, note: 'The pans too, please' });
	expect((await call(samsPhone, 'GET /group')).body).toMatchObject({ coins: 0, tasks: [{ state: { is: 'claimed', by: sam.id, sentBack: 'The pans too, please' } }] });
});

test('people can give back only their own tasks', async () => {
	const task = await add();
	await call(samsPhone, 'POST /tasks/claim', { task });
	for (const route of ['POST /tasks/give-back', 'POST /tasks/done']) expect((await call(alexsPhone, route, { task })).status).toBe(409);
	expect((await call(samsPhone, 'POST /tasks/give-back', { task })).body.tasks).toMatchObject([{ state: { is: 'open' } }]);
});

test('a leader can free a task or hand it to someone else', async () => {
	const task = await add();
	await call(samsPhone, 'POST /tasks/claim', { task });
	await call(family.dad, 'POST /tasks/assign', { task, person: alex.id });
	expect(await taskNow()).toMatchObject({ is: 'claimed', by: alex.id });
	await call(family.dad, 'POST /tasks/assign', { task, person: null });
	expect(await taskNow()).toEqual({ is: 'open' });
});

test('only the person a task is for can claim it', async () => {
	const task = await add({ reserved: sam.id });
	expect((await call(alexsPhone, 'POST /tasks/claim', { task })).status).toBe(403);
	expect((await call(samsPhone, 'POST /tasks/claim', { task })).status).toBe(200);
});

test('a claim that runs out of time goes back to the board', async () => {
	const task = await add({ minutes: 30 });
	await call(samsPhone, 'POST /tasks/claim', { task });
	await family.cloudflare.skipAhead(29 * MINUTE);
	expect((await taskNow())?.is).toBe('claimed');
	await family.cloudflare.skipAhead(31 * MINUTE);
	expect((await call(samsPhone, 'POST /tasks/done', { task })).status).toBe(409);
	expect(await taskNow()).toEqual({ is: 'open' });
});

test('a claim runs out by itself while a phone is watching', async () => {
	const task = await add({ minutes: 1 });
	await call(samsPhone, 'POST /tasks/claim', { task });
	await family.cloudflare.skipAhead(57_000);
	// Any change sets the group's timer again, by its new clock.
	await call(alexsPhone, 'POST /tasks/suggest', { title: 'Nap', note: null });
	const { views } = await family.watch(alexsPhone);
	await expect.poll(() => views.map(({ tasks }) => tasks.find(({ id }: Task) => id === task)?.state.is), { timeout: 10_000 }).toEqual(['claimed', 'open']);
}, 15_000);

test('a member suggests a task, and a leader sets the reward', async () => {
	const { body } = await call(samsPhone, 'POST /tasks/suggest', { title: 'Wash the car', note: null });
	const task = body.tasks[0].id;
	expect(body.tasks).toMatchObject([{ state: { is: 'suggested', by: sam.id } }]);
	expect((await call(alexsPhone, 'GET /group')).body.tasks).toEqual([]);
	expect((await call(samsPhone, 'POST /tasks/claim', { task })).status).toBe(409);
	await call(family.dad, 'POST /tasks/edit', { ...DISHES, title: 'Wash the car', task, reward: 20 });
	expect((await call(alexsPhone, 'GET /group')).body.tasks).toMatchObject([{ title: 'Wash the car', reward: 20, state: { is: 'open' } }]);
});

test('a claimed task cannot be changed or removed', async () => {
	const task = await add();
	await call(samsPhone, 'POST /tasks/claim', { task });
	expect((await call(family.dad, 'POST /tasks/edit', { ...DISHES, task, reward: 1 })).status).toBe(409);
	expect((await call(family.dad, 'POST /tasks/remove', { task })).status).toBe(409);
});

test('names bring back how they were last set up', async () => {
	await add({ reward: 5 });
	await family.cloudflare.skipAhead(MINUTE);
	await add({ title: 'dishes', icon: '🍽️', note: 'Pans too', reward: 8, minutes: 30 });
	expect((await family.lead('GET /group')).lead.remembered).toEqual([{ title: 'dishes', icon: '🍽️', note: 'Pans too', reward: 8, checked: true, minutes: 30, reserved: null, teamwork: null }]);
});

test('live pages get every change, and a disconnected one is told', async () => {
	const phone = await family.watch(samsPhone);
	expect(phone.status).toBe(101);
	await add();
	await expect.poll(() => phone.views.length).toBe(2);
	expect(phone.views[1]).toMatchObject({ you: { name: 'Sam' }, tasks: [{ title: 'Dishes' }] });
	expect(phone.views[1]).not.toHaveProperty('lead');
	expect(phone.views[1].version).toBeGreaterThan(phone.views[0].version);
	const { devices } = (await family.lead('GET /group')).lead;
	await family.lead('POST /devices/disconnect', { device: devices.find(({ person }) => person === sam.id)?.id });
	await expect.poll(() => phone.views.at(-1)).toEqual({ problem: { is: 'key' } });
	expect((await call(family.dad, 'POST /tasks', DISHES)).status).toBe(200);
	expect((await family.watch('made-up')).status).toBe(401);
});

test('task details are checked', async () => {
	for (const wrong of [{ title: '' }, { icon: 'x' }, { icon: '🍽️🍽️' }, { reward: -1 }, { reward: 1.5 }, { reward: '5' }, { due: 'soon' }, { minutes: 99_999 }, { reserved: 'nobody' }, { checked: 'yes' }]) {
		expect([wrong, (await call(family.dad, 'POST /tasks', { ...DISHES, ...wrong })).status]).toEqual([wrong, 400]);
	}
	expect((await family.lead('GET /group')).tasks).toEqual([]);
});
