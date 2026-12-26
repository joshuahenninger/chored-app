import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HistoryEntry, Person, Rest, Task, Teamwork } from '../shared/api.ts';
import { sharesOf } from '../shared/team.ts';
import { startFamily } from './family.ts';

const MINUTE = 60_000;
const split = (rest: Rest): Teamwork => ({ is: 'split', rest });

describe('what each person gets', () => {
	const shares = (reward: number, teamwork: Teamwork | null, [by = '', ...helpers]: string[] = ['sam', 'alex', 'kim'], golden = false, said: Record<string, number> | null = null) => [
		...(sharesOf({ reward, golden, teamwork, state: { is: 'done', by, helpers, shares: said } })?.values() ?? ['nobody has said']),
	];

	test('everyone gets the whole reward, or an even part of it', () => {
		expect(shares(10, null, ['sam'])).toEqual([10]);
		expect(shares(10, { is: 'each' })).toEqual([10, 10, 10]);
		for (const is of ['up', 'claimant', 'everyone', 'nobody'] as const) expect(shares(9, split({ is }))).toEqual([3, 3, 3]);
		expect(shares(10, split({ is: 'nobody' }), ['sam'])).toEqual([10]);
	});

	test('eleven coins between three people leave two over', () => {
		expect(shares(11, split({ is: 'up' }))).toEqual([4, 4, 4]);
		expect(shares(11, split({ is: 'claimant' }))).toEqual([5, 3, 3]);
		expect(shares(11, split({ is: 'everyone' }))).toEqual([5, 5, 5]);
		expect(shares(11, split({ is: 'nobody' }))).toEqual([3, 3, 3]);
		expect(shares(11, split({ is: 'people', people: ['kim'] }))).toEqual([3, 3, 5]);
		expect(shares(11, split({ is: 'people', people: ['kim', 'alex'] }))).toEqual([3, 4, 4]);
	});

	test('certain people split what is left in the order that they were added, and only if they helped', () => {
		const four = ['sam', 'alex', 'kim', 'lee'];
		expect(shares(11, split({ is: 'people', people: ['lee', 'alex'] }), four)).toEqual([2, 4, 2, 3]);
		expect(shares(11, split({ is: 'people', people: ['mom', 'kim'] }), four)).toEqual([2, 2, 5, 2]);
		expect(shares(11, split({ is: 'people', people: ['mom'] }), four)).toEqual([5, 2, 2, 2]);
	});

	test('whoever claimed it has to say, unless they did it alone', () => {
		expect(shares(11, { is: 'chosen' })).toEqual(['nobody has said']);
		expect(shares(11, { is: 'chosen' }, ['sam'])).toEqual([11]);
		expect(shares(11, { is: 'chosen' }, undefined, false, { sam: 2, alex: 9 })).toEqual([2, 9, 0]);
	});

	test('a golden task doubles before it is split', () => {
		expect(shares(5, split({ is: 'claimant' }), undefined, true)).toEqual([4, 3, 3]);
		expect(shares(5, { is: 'each' }, undefined, true)).toEqual([10, 10, 10]);
	});

	test('a reward smaller than the team can leave some with nothing', () => {
		expect(shares(2, split({ is: 'claimant' }))).toEqual([2, 0, 0]);
		expect(shares(2, split({ is: 'up' }))).toEqual([1, 1, 1]);
		expect(shares(0, split({ is: 'up' }))).toEqual([0, 0, 0]);
	});
});

describe('in a group', () => {
	let family: Awaited<ReturnType<typeof startFamily>>;
	let [sam, alex, kim] = [] as unknown as [Person, Person, Person];
	let [samsPhone, alexsPhone, kimsPhone] = [] as unknown as [string, string, string];

	beforeEach(async () => {
		family = await startFamily();
		[sam, alex, kim] = [await family.add('Sam'), await family.add('Alex'), await family.add('Kim')];
		[samsPhone, alexsPhone, kimsPhone] = [await family.connect(sam.id), await family.connect(alex.id), await family.connect(kim.id)];
	});
	afterEach(() => family.cloudflare.stop());

	const GARAGE = { title: 'Garage', icon: null, note: null, reward: 11, golden: false, checked: true, due: null, minutes: null, reserved: null, teamwork: split({ is: 'claimant' }) };

	const call = (secret: string, route: string, input?: object) => family.call(secret, route, input);
	const taskNow = async (): Promise<Task | undefined> => (await family.lead('GET /group')).tasks[0];
	const coins = async () => {
		const { lead } = await family.lead('GET /group');
		return [sam, alex, kim].map(({ id }) => lead.coins[id]);
	};
	const history = async (): Promise<HistoryEntry[]> => (await call(family.dad, 'GET /history')).body;
	const streaks = async () => (await Promise.all([samsPhone, alexsPhone, kimsPhone].map((phone) => call(phone, 'GET /group')))).map(({ body }) => body.fun.streak);

	/** Adds a task. The first of the people claims it, and adds the others. */
	async function start(details: Partial<Task> = {}, [claimant, ...others]: Person[] = [sam, alex, kim]): Promise<string> {
		const task = (await family.lead('POST /tasks', { ...GARAGE, ...details })).tasks.at(-1)?.id ?? '';
		if (!claimant) return task;
		const phone = { [sam.id]: samsPhone, [alex.id]: alexsPhone, [kim.id]: kimsPhone }[claimant.id] ?? family.dad;
		expect((await call(phone, 'POST /tasks/claim', { task })).status).toBe(200);
		if (others.length > 0) expect((await call(phone, 'POST /tasks/team', { task, people: [claimant, ...others].map(({ id }) => id) })).status).toBe(200);
		return task;
	}

	test('a team finishes a task together, and each gets their part once', async () => {
		await family.lead('POST /goal', { title: 'Zoo', icon: null, amount: 100 });
		const task = await start();
		expect((await taskNow())?.state).toEqual({ is: 'claimed', by: sam.id, helpers: [alex.id, kim.id], until: null, sentBack: null });
		const finishes = await Promise.all([alexsPhone, samsPhone].map((phone) => call(phone, 'POST /tasks/done', { task })));
		expect(finishes.map(({ status }) => status).sort()).toEqual([200, 409]);
		expect((await taskNow())?.state).toEqual({ is: 'done', by: sam.id, helpers: [alex.id, kim.id], shares: null });
		const approvals = await Promise.all([1, 2, 3].map(() => call(family.dad, 'POST /tasks/approve', { task })));
		expect(approvals.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
		expect(await coins()).toEqual([5, 3, 3]);
		expect(await streaks()).toEqual([1, 1, 1]);
		expect((await family.lead('GET /group')).fun.goal?.earned).toBe(11);
	});

	test('everyone on a team can add people until it is done, and nobody else joins in', async () => {
		const task = await start({}, [sam, alex]);
		const team = async (phone: string, ...people: Person[]) => (await call(phone, 'POST /tasks/team', { task, people: people.map(({ id }) => id) })).status;
		expect((await call(kimsPhone, 'POST /tasks/claim', { task })).body).toEqual({ problem: { is: 'taken', by: 'Sam' } });
		expect(await team(kimsPhone, sam, alex, kim)).toBe(403);
		expect(await team(alexsPhone, sam, alex, kim)).toBe(200);
		expect((await taskNow())?.state).toMatchObject({ is: 'claimed', by: sam.id, helpers: [alex.id, kim.id] });
		// Only whoever claimed it can take others off, and people leave another way.
		for (const people of [[sam, alex], [alex, kim], [sam, kim]]) expect(await team(alexsPhone, ...people)).toBe(403);
		expect(await team(samsPhone, alex, kim)).toBe(403);
		expect(await team(samsPhone, sam, kim)).toBe(200);
		expect((await taskNow())?.state).toMatchObject({ is: 'claimed', by: sam.id, helpers: [kim.id] });
		await call(kimsPhone, 'POST /tasks/done', { task });
		for (const phone of [samsPhone, kimsPhone]) expect(await team(phone, sam, kim, alex)).toBe(403);
	});

	test('someone hears that they are on a team, unless they picked it', async () => {
		await family.notify(samsPhone);
		const alexHears = await family.notify(alexsPhone);
		const { sent } = family.cloudflare.push;
		await vi.waitFor(() => expect(sent).toHaveLength(2));
		await start({}, [sam, alex]);
		await vi.waitFor(() => expect(sent.length).toBeGreaterThan(2));
		expect(sent.slice(2)).toMatchObject([{ endpoint: alexHears, title: 'Sam added you to a team', body: 'Garage, for 11 coins to split' }]);
	});

	test('everyone can get the whole reward, and it all counts toward the goal', async () => {
		await family.lead('POST /goal', { title: 'Zoo', icon: null, amount: 100 });
		const task = await start({ teamwork: { is: 'each' }, golden: true, checked: false });
		await call(samsPhone, 'POST /tasks/done', { task });
		expect(await coins()).toEqual([22, 22, 22]);
		expect((await family.lead('GET /group')).fun.goal?.earned).toBe(66);
	});

	test('whoever claimed it says who gets what, up to the whole reward', async () => {
		const task = await start({ teamwork: { is: 'chosen' }, golden: true });
		const done = async (shares: unknown) => (await call(samsPhone, 'POST /tasks/done', { task, shares })).status;
		expect((await call(samsPhone, 'POST /tasks/done', { task })).status).toBe(409);
		expect(await done({ [sam.id]: 22 })).toBe(409);
		const fair = { [sam.id]: 12, [alex.id]: 8, [kim.id]: 0 };
		for (const input of [{ task }, { task, shares: fair }]) expect((await call(alexsPhone, 'POST /tasks/done', input)).status).toBe(403);
		expect(await done({ ...fair, nobody: 1 })).toBe(409);
		for (const wrong of [{ ...fair, [kim.id]: 3 }, { ...fair, [kim.id]: -1 }, { ...fair, [kim.id]: 0.5 }, null]) expect(await done(wrong)).toBe(400);
		expect((await taskNow())?.state.is).toBe('claimed');
		expect(await done(fair)).toBe(200);
		expect((await taskNow())?.state).toMatchObject({ is: 'done', shares: fair });

		await family.lead('POST /goal', { title: 'Zoo', icon: null, amount: 100 });
		await family.lead('POST /tasks/approve', { task });
		expect(await coins()).toEqual([12, 8, 0]);
		expect((await family.lead('GET /group')).fun.goal?.earned).toBe(20);
	});

	test('a leader who checks it can change who gets what', async () => {
		const task = await start({ teamwork: { is: 'chosen' } }, [sam, alex]);
		await call(samsPhone, 'POST /tasks/done', { task, shares: { [sam.id]: 11, [alex.id]: 0 } });
		expect((await call(samsPhone, 'POST /tasks/approve', { task })).status).toBe(403);
		expect((await call(family.dad, 'POST /tasks/approve', { task, shares: { [sam.id]: 11, [alex.id]: 1 } })).status).toBe(400);
		await family.lead('POST /tasks/approve', { task, shares: { [sam.id]: 6, [alex.id]: 5 } });
		expect(await coins()).toEqual([6, 5, 0]);
	});

	test('what someone chose pays at once when nobody checks it, and they choose again after it is sent back', async () => {
		const shares = { [sam.id]: 4, [alex.id]: 7 };
		const unchecked = await start({ teamwork: { is: 'chosen' }, checked: false }, [sam, alex]);
		await call(samsPhone, 'POST /tasks/done', { task: unchecked, shares });
		expect(await coins()).toEqual([4, 7, 0]);

		const checked = await start({ teamwork: { is: 'chosen' } }, [sam, alex]);
		await call(samsPhone, 'POST /tasks/done', { task: checked, shares });
		await family.lead('POST /tasks/send-back', { task: checked, note: null });
		expect((await call(samsPhone, 'POST /tasks/done', { task: checked })).status).toBe(409);
	});

	test('someone who does such a task alone gets all of it, without saying so', async () => {
		const task = await start({ teamwork: { is: 'chosen' } }, [sam]);
		await call(samsPhone, 'POST /tasks/done', { task });
		await family.lead('POST /tasks/approve', { task });
		expect(await coins()).toEqual([11, 0, 0]);
	});

	test('the history has one entry for each person, with who helped them', async () => {
		const task = await start({}, [sam, alex]);
		await call(samsPhone, 'POST /tasks/done', { task });
		await family.lead('POST /tasks/approve', { task });
		const paid = async () => (await history()).slice(0, 2);
		expect(await paid()).toMatchObject([
			{ is: 'paid', title: 'Garage', person: 'Alex', helpers: ['Sam'], by: 'Dad', amount: 5 },
			{ is: 'paid', title: 'Garage', person: 'Sam', helpers: ['Alex'], by: 'Dad', amount: 6 },
		]);
		await family.lead('POST /people/remove', { person: sam.id });
		expect(await history()).toContainEqual(expect.objectContaining({ is: 'paid', person: 'Alex', helpers: ['Sam'], amount: 5 }));
		const { body } = await call(family.dad, 'GET /export');
		expect(body.tasks).toMatchObject([{ teamwork: GARAGE.teamwork, person: sam.id, helpers: [alex.id] }]);
		expect(body.coins.map(({ person, amount }: { person: string; amount: number }) => [person, amount])).toEqual([
			[sam.id, 6],
			[alex.id, 5],
		]);
	});

	test('the history says who had a task, and who was on their team', async () => {
		const task = await start({}, [sam, alex]);
		await call(samsPhone, 'POST /tasks/team', { task, people: [sam.id, kim.id] });
		await family.lead('POST /tasks/team', { task, people: [sam.id, kim.id, alex.id] });
		await call(kimsPhone, 'POST /tasks/give-back', { task });
		await call(samsPhone, 'POST /tasks/give-back', { task });
		await call(alexsPhone, 'POST /tasks/give-back', { task });
		await family.lead('POST /tasks/assign', { task, person: kim.id });
		await family.lead('POST /tasks/assign', { task, person: null });
		expect((await history()).map(({ is, person, by, helpers }) => [is, person, by, helpers]).reverse()).toEqual([
			['claimed', 'Sam', null, []],
			['joined', 'Alex', 'Sam', ['Sam']],
			['left', 'Alex', 'Sam', ['Sam']],
			['joined', 'Kim', 'Sam', ['Sam']],
			['joined', 'Alex', 'Dad', ['Sam', 'Kim']],
			['left', 'Kim', null, ['Sam', 'Alex']],
			['left', 'Sam', null, ['Alex']],
			['returned', 'Alex', null, []],
			['assigned', 'Kim', 'Dad', []],
			['freed', 'Kim', 'Dad', []],
		]);
		expect((await call(samsPhone, 'GET /history')).status).toBe(403);
	});

	test('a change to a finished task shows when it was made, and not when the task was finished', async () => {
		const task = await start({ minutes: 30 }, [sam]);
		await call(samsPhone, 'POST /tasks/done', { task });
		await family.cloudflare.skipAhead(60 * MINUTE);
		await family.lead('POST /tasks/team', { task, people: [sam.id, alex.id] });
		await family.lead('POST /tasks/approve', { task });
		const [alexPaid, , joined] = await history();
		expect([alexPaid?.is, joined?.is]).toEqual(['paid', 'joined']);
		expect(Date.parse(joined?.at ?? '') - Date.parse(alexPaid?.at ?? '')).toBeGreaterThan(59 * MINUTE);
	});

	test('a task for one person waits for them, and then they can add others', async () => {
		const task = await start({ reserved: sam.id }, []);
		expect((await call(alexsPhone, 'POST /tasks/claim', { task })).status).toBe(403);
		await call(samsPhone, 'POST /tasks/claim', { task });
		expect((await call(samsPhone, 'POST /tasks/team', { task, people: [sam.id, alex.id] })).status).toBe(200);
	});

	test('anyone can leave, and the task goes back to the board after the last one does', async () => {
		const task = await start();
		await call(alexsPhone, 'POST /tasks/give-back', { task });
		expect((await taskNow())?.state).toMatchObject({ is: 'claimed', by: sam.id, helpers: [kim.id] });
		expect((await call(alexsPhone, 'POST /tasks/give-back', { task })).status).toBe(409);
		await call(samsPhone, 'POST /tasks/give-back', { task });
		expect((await taskNow())?.state).toMatchObject({ is: 'claimed', by: kim.id, helpers: [] });
		await call(kimsPhone, 'POST /tasks/give-back', { task });
		expect((await taskNow())?.state).toEqual({ is: 'open' });
	});

	test('when whoever claimed it leaves, the next person on the team divides the reward', async () => {
		const task = await start({ teamwork: { is: 'chosen' }, checked: false });
		await call(samsPhone, 'POST /tasks/give-back', { task });
		const shares = { [alex.id]: 5, [kim.id]: 6 };
		expect((await call(kimsPhone, 'POST /tasks/done', { task, shares })).status).toBe(403);
		expect((await call(alexsPhone, 'POST /tasks/done', { task, shares })).status).toBe(200);
		expect(await coins()).toEqual([0, 5, 6]);
	});

	test('sending a team task back tells everyone and keeps the team, but not the day', async () => {
		const [samHears, alexHears] = [await family.notify(samsPhone), await family.notify(alexsPhone)];
		const task = await start({}, [sam, alex]);
		await call(samsPhone, 'POST /tasks/done', { task });
		expect(await streaks()).toEqual([1, 1, 0]);
		const { sent } = family.cloudflare.push;
		await vi.waitFor(() => expect(sent.at(-1)?.title).toBe('Sam added you to a team'));
		const before = sent.length;
		await family.lead('POST /tasks/send-back', { task, note: 'Sweep it' });
		await vi.waitFor(() => expect(sent).toHaveLength(before + 2));
		expect(sent.slice(before).map(({ endpoint, body }) => [endpoint, body]).sort()).toEqual([[samHears, 'Garage: Sweep it'], [alexHears, 'Garage: Sweep it']].sort());
		expect((await taskNow())?.state).toMatchObject({ is: 'claimed', by: sam.id, helpers: [alex.id], sentBack: 'Sweep it' });
		expect(await streaks()).toEqual([0, 0, 0]);
	});

	test('a time limit runs out for the whole team', async () => {
		const task = await start({ minutes: 30 }, [sam]);
		await family.cloudflare.skipAhead(20 * MINUTE);
		await call(samsPhone, 'POST /tasks/team', { task, people: [sam.id, alex.id] });
		await family.cloudflare.skipAhead(29 * MINUTE);
		expect((await taskNow())?.state.is).toBe('claimed');
		await family.cloudflare.skipAhead(31 * MINUTE);
		expect((await taskNow())?.state).toEqual({ is: 'open' });
		expect((await history())[0]).toMatchObject({ is: 'ranOut', person: 'Sam', helpers: ['Alex'], by: null });
	});

	test('a leader changes who did a finished task before it pays', async () => {
		const task = await start({}, [sam, alex]);
		await call(samsPhone, 'POST /tasks/done', { task });
		await family.lead('POST /tasks/team', { task, people: [kim.id, alex.id] });
		expect((await taskNow())?.state).toEqual({ is: 'done', by: alex.id, helpers: [kim.id], shares: null });
		expect(await streaks()).toEqual([0, 1, 1]);
		await family.lead('POST /tasks/approve', { task });
		expect(await coins()).toEqual([0, 6, 5]);
	});

	test('a leader adds people to a claimed task, but never to a task for one', async () => {
		await family.notify(kimsPhone);
		const task = await start({}, [sam]);
		await family.lead('POST /tasks/team', { task, people: [sam.id, kim.id] });
		const { sent } = family.cloudflare.push;
		await vi.waitFor(() => expect(sent.at(-1)).toMatchObject({ title: 'Dad added you to a team', body: 'Garage, for 11 coins to split' }));
		for (const people of [[], ['nobody'], 'Sam', undefined]) expect((await call(family.dad, 'POST /tasks/team', { task, people })).status).toBe(400);
		const alone = await start({ teamwork: null }, [sam]);
		expect((await call(family.dad, 'POST /tasks/team', { task: alone, people: [sam.id, kim.id] })).status).toBe(409);
	});

	test('removing a person takes them off a team, and the rest keep the task', async () => {
		const shared = await start({ teamwork: split({ is: 'people', people: [sam.id] }) }, [sam, alex]);
		await call(samsPhone, 'POST /tasks/done', { task: shared });
		await family.lead('POST /people/remove', { person: sam.id });
		expect((await taskNow())?.state).toEqual({ is: 'done', by: alex.id, helpers: [], shares: null });
		expect((await family.lead('POST /tasks/approve', { task: shared })).lead.coins).toMatchObject({ [alex.id]: 11 });
	});

	test('names and repeating tasks remember how a team is paid', async () => {
		await start({}, []);
		expect((await family.lead('GET /group')).lead.remembered[0]).toMatchObject({ title: 'Garage', teamwork: GARAGE.teamwork });
		const { golden: _, due: __, ...details } = GARAGE;
		const schedule = { is: 'week', days: [0, 1, 2, 3, 4, 5, 6], every: 1, from: '2026-01-01', at: '00:00', due: null };
		const { lead, tasks } = await family.lead('POST /templates', { ...details, title: 'Rake', schedule, missed: 'replace' });
		expect(lead.templates).toMatchObject([{ title: 'Rake', teamwork: GARAGE.teamwork }]);
		expect(tasks.find(({ title }) => title === 'Rake')).toMatchObject({ teamwork: GARAGE.teamwork, state: { is: 'open' } });
	});

	test('how a team is paid is checked', async () => {
		for (const teamwork of ['each', { is: 'half' }, { is: 'split' }, split({ is: 'people', people: [] }), split({ is: 'people', people: ['nobody'] }), { is: 'split', rest: { is: 'luck' } }]) {
			expect([teamwork, (await call(family.dad, 'POST /tasks', { ...GARAGE, teamwork })).status]).toEqual([teamwork, 400]);
		}
		// A page from before teamwork doesn't send it.
		const { teamwork: _, ...before } = GARAGE;
		expect((await family.lead('POST /tasks', before)).tasks).toMatchObject([{ title: 'Garage', teamwork: null }]);
	});
});
