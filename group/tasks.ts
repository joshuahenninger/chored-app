import type { RememberedTask, Settings, Task, TaskState } from '../shared/api.ts';
import { sharesOf, worthOf } from '../shared/team.ts';
import type { Coins } from './coins.ts';
import type { Fun } from './fun.ts';
import type { Happening, Happened, History } from './history.ts';
import type { TaskDetails } from './input.ts';
import type { PersonRow, Records } from './records.ts';
import { Refusal } from './refusal.ts';
import { addColumns } from './tables.ts';

type TaskRow = {
	id: string;
	title: string;
	icon: string | null;
	note: string | null;
	reward: number;
	/** Whether it pays double. */
	golden: number;
	checked: number;
	due: number | null;
	/** How long someone has after claiming it. */
	minutes: number | null;
	/** The only person who may claim it. */
	reserved: string | null;
	/** JSON that says how a team is paid. Nothing, when only one person can do it. */
	teamwork: string | null;
	/** The template that added it. */
	template: string | null;
	state: 'suggested' | 'open' | 'claimed' | 'done' | 'paid' | 'missed';
	/** Who suggested it, claimed it, or did it, going by its state. */
	person: string | null;
	/** JSON with whoever is on their team, in the order they were added. Nothing, when nobody is. */
	helpers: string | null;
	/** JSON that says how much each person gets, when whoever claimed it chose that. */
	shares: string | null;
	claimed_at: number | null;
	/** When a claim runs out. */
	until: number | null;
	/** When to say that a claim is about to run out. Nothing, after that. */
	warn: number | null;
	/** When to say that a claimed task is almost due. Nothing, after that. */
	remind: number | null;
	/** What a leader said when they sent it back. */
	sent_back: string | null;
	done_at: number | null;
	added: number;
};

/** Something that whoever is on a task has little time left for, and when that time is up. */
type AlmostUp = { people: string[]; title: string; at: number };

const TABLES = `
	CREATE TABLE IF NOT EXISTS tasks (
		id TEXT PRIMARY KEY, title TEXT NOT NULL, note TEXT, reward INTEGER NOT NULL, checked INTEGER NOT NULL,
		due INTEGER, minutes INTEGER, reserved TEXT, state TEXT NOT NULL, person TEXT, until INTEGER, sent_back TEXT,
		done_at INTEGER, added INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS tasks_by_state ON tasks (state);
	CREATE TABLE IF NOT EXISTS remembered (title TEXT PRIMARY KEY COLLATE NOCASE, details TEXT NOT NULL, latest INTEGER NOT NULL);
	CREATE INDEX IF NOT EXISTS remembered_by_latest ON remembered (latest);
`;

const MINUTE = 60_000;
/** The most time someone has left when they hear that it is almost up. When they had less than four hours, it is a quarter of that. */
const LONGEST_WARNING = 60 * MINUTE;

/**
 * The board. Every change checks and saves without waiting, so two people can't both win.
 * `by` is always the id of whoever asked for the change.
 */
export class Tasks {
	private readonly sql: SqlStorage;
	private readonly records: Records;
	private readonly history: History;
	private readonly coins: Coins;
	private readonly fun: Fun;

	constructor(sql: SqlStorage, records: Records, history: History, coins: Coins, fun: Fun) {
		this.sql = sql;
		this.records = records;
		this.history = history;
		this.coins = coins;
		this.fun = fun;
		sql.exec(TABLES);
		addColumns(sql, 'tasks', { template: 'TEXT', claimed_at: 'INTEGER', icon: 'TEXT', golden: 'INTEGER NOT NULL DEFAULT 0', warn: 'INTEGER', remind: 'INTEGER', teamwork: 'TEXT', helpers: 'TEXT', shares: 'TEXT' });
		records.once('hasRemembered', () => {
			const latest = sql.exec<TaskRow>("SELECT *, MAX(added) FROM tasks WHERE state != 'suggested' GROUP BY title COLLATE NOCASE").toArray();
			for (const task of latest) this.remember(showTask(task), task.added);
		});
		records.once('hasDays', () => {
			const done = sql.exec<{ person: string; done_at: number }>("SELECT person, done_at FROM tasks WHERE state IN ('done', 'paid') AND done_at IS NOT NULL").toArray();
			for (const { person, done_at } of done) fun.addDay(person, done_at);
		});
	}

	/** The tasks that a person sees. A suggestion shows only to leaders and to whoever made it. */
	board({ id, role }: PersonRow): Task[] {
		return this.sql
			.exec<TaskRow>(
				"SELECT * FROM tasks WHERE state IN ('open', 'claimed', 'done') OR (state = 'suggested' AND (person = ? OR ?)) ORDER BY golden DESC, due IS NULL, due, added, rowid",
				...[id, role === 'leader' ? 1 : 0],
			)
			.toArray()
			.map(showTask);
	}

	/** How each task name was last set up, newest first. */
	remembered(): RememberedTask[] {
		const people = new Set(this.records.people().map(({ id }) => id));
		return this.sql
			.exec<{ details: string }>('SELECT details FROM remembered ORDER BY latest DESC LIMIT 100')
			.toArray()
			.map(({ details }) => {
				const task: RememberedTask = JSON.parse(details);
				return { ...task, reserved: task.reserved && people.has(task.reserved) ? task.reserved : null };
			});
	}

	private remember({ title, icon, note, reward, checked, minutes, reserved, teamwork = null }: RememberedTask, at: number): void {
		const details: RememberedTask = { title, icon, note, reward, checked, minutes, reserved, teamwork };
		this.sql.exec('INSERT OR REPLACE INTO remembered VALUES (?, ?, ?)', title, JSON.stringify(details), at);
	}

	/** Turns a random unclaimed task golden, if there is one. */
	turnGolden(): boolean {
		const task = this.sql.exec<TaskRow>("SELECT * FROM tasks WHERE state = 'open' AND golden = 0 AND reward > 0 ORDER BY RANDOM() LIMIT 1").toArray()[0];
		if (!task) return false;
		this.sql.exec('UPDATE tasks SET golden = 1 WHERE id = ?', task.id);
		this.note('task turned golden', { ...task, golden: 1 }, { by: null });
		return true;
	}

	settings(): Settings {
		return { checked: this.records.fact('checked') !== 'no', reward: Number(this.records.fact('reward') ?? 5) };
	}

	add(details: TaskDetails, by: string): void {
		const id = crypto.randomUUID();
		this.insert(id, details, 'open', null, null);
		this.note('task added', this.find(id, 'open'), { by });
	}

	/** Adds a template's task, unless it is already there. */
	addScheduled(template: string, turn: number, details: TaskDetails): void {
		const id = `${template}_${turn}`;
		if (this.sql.exec('SELECT id FROM tasks WHERE id = ?', id).toArray().length > 0) return;
		this.insert(id, details, 'open', null, template);
		this.note('task added', this.find(id, 'open'), { by: null });
	}

	/** Takes a template's unclaimed tasks off the board. */
	miss(template: string): void {
		for (const task of this.sql.exec<TaskRow>("SELECT * FROM tasks WHERE template = ? AND state = 'open'", template).toArray()) {
			this.sql.exec("UPDATE tasks SET state = 'missed' WHERE id = ?", task.id);
			this.note('task missed', task, { by: null, person: task.reserved });
		}
	}

	suggest(title: string, note: string | null, by: string): void {
		const id = crypto.randomUUID();
		this.insert(id, { title, icon: null, note, ...this.settings(), golden: false, due: null, minutes: null, reserved: null, teamwork: null }, 'suggested', by, null);
		this.note('task suggested', this.find(id, 'suggested'), { by });
	}

	private insert(id: string, details: TaskDetails, state: TaskRow['state'], person: string | null, template: string | null): void {
		const { title, icon, note, reward, golden, checked, due, minutes, reserved, teamwork } = details;
		this.sql.exec(
			'INSERT INTO tasks (id, title, icon, note, reward, golden, checked, due, minutes, reserved, teamwork, state, person, template, added) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
			...[id, title, icon, note, reward, golden ? 1 : 0, checked ? 1 : 0, due, minutes, reserved, teamwork && JSON.stringify(teamwork), state, person, template, Date.now()],
		);
		if (state !== 'suggested') this.remember(details, Date.now());
	}

	/** Changes a task that nobody has claimed. A suggestion joins the board this way. */
	edit(id: string, details: TaskDetails, by: string): void {
		const { title, icon, note, reward, golden, checked, due, minutes, reserved, teamwork } = details;
		const before = this.find(id, 'open', 'suggested');
		this.sql.exec(
			"UPDATE tasks SET title = ?, icon = ?, note = ?, reward = ?, golden = ?, checked = ?, due = ?, minutes = ?, reserved = ?, teamwork = ?, state = 'open', person = NULL WHERE id = ?",
			...[title, icon, note, reward, golden ? 1 : 0, checked ? 1 : 0, due, minutes, reserved, teamwork && JSON.stringify(teamwork), id],
		);
		this.remember(details, Date.now());
		this.note(before.state === 'suggested' ? 'task added' : 'task edited', this.find(id, 'open'), { by, person: before.person });
	}

	remove(id: string, by: string): void {
		const task = this.find(id, 'open', 'suggested');
		this.sql.exec('DELETE FROM tasks WHERE id = ?', id);
		this.note('task deleted', task, { by });
	}

	claim(id: string, by: string): void {
		const task = this.find(id, 'open', 'claimed', 'done');
		if (task.state !== 'open') throw new Refusal(task.person && task.person !== by ? { is: 'taken', by: this.records.person(task.person).name } : { is: 'changed' });
		if (task.reserved && task.reserved !== by) throw new Refusal({ is: 'notAllowed' });
		this.give(task, [by], null, 'task claimed', by);
	}

	/** Gives a task to a person, or back to the board. */
	assign(id: string, person: string | null, by: string): void {
		const task = this.find(id, 'open', 'claimed');
		if (person) this.give(task, [person], null, 'task assigned', by);
		else this.free(task, 'task freed', by);
	}

	/** Changes who is on a team. Everyone on it can add others until the task is done, and a leader can change it until it pays. The ones who stay keep their order. */
	setTeam(id: string, people: string[], { id: by, role }: PersonRow): void {
		const task = this.find(id, 'claimed', 'done');
		if (!task.teamwork) throw new Refusal({ is: 'changed' });
		const before = teamOf(task);
		// Whoever claimed the task can also take others off. Leaving is up to each person, and isn't done here.
		const staying = task.person === by ? [by] : before;
		const isTheirs = task.state === 'claimed' && before.includes(by) && staying.every((person) => people.includes(person));
		if (role !== 'leader' && !isTheirs) throw new Refusal({ is: 'notAllowed' });
		const added = people.filter((person) => !before.includes(person));
		const after = this.saveTeam(task, [...before.filter((person) => people.includes(person)), ...added]);
		for (const person of before.filter((person) => !people.includes(person))) {
			if (task.done_at) this.fun.dropDay(person, task.done_at);
			this.note('task left', task, { by, person });
		}
		for (const person of added) {
			if (task.done_at) this.fun.addDay(person, task.done_at);
			this.note('task joined', after, { by, person });
		}
	}

	/** Takes a person off a claimed task. The others keep it, and it goes back to the board when there are none. */
	giveBack(id: string, by: string): void {
		const task = this.findMine(id, by);
		if (teamOf(task).length === 1) this.free(task, 'task given back', by);
		else this.leave(task, by, by);
	}

	/**
	 * Finishes a claimed task, for everyone on it. It pays now, unless a leader has to check it.
	 * `said` is what each person gets, for a task where whoever claimed it chooses that.
	 */
	finish(id: string, said: Map<string, number> | undefined, { id: by, role }: PersonRow): void {
		const claimed = this.findMine(id, by);
		// Finishing such a task divides its reward, and that is up to whoever claimed it.
		if (claimed.person !== by && showTask(claimed).teamwork?.is === 'chosen') throw new Refusal({ is: 'notAllowed' });
		const now = Date.now();
		const task: TaskRow = { ...claimed, state: 'done', done_at: now, until: null, sent_back: null, shares: divide(claimed, said) };
		if (!sharesOf(showTask(task))) throw new Refusal({ is: 'changed' });
		this.sql.exec("UPDATE tasks SET state = 'done', done_at = ?, until = NULL, sent_back = NULL, shares = ? WHERE id = ?", now, task.shares, id);
		for (const person of teamOf(task)) this.fun.addDay(person, now);
		this.note('task done', task, { by });
		// A leader could approve their own task anyway.
		if (!task.checked || role === 'leader') this.pay(task, by);
	}

	/** Pays for a finished task. `said` changes what each person gets, for a task where whoever claimed it chose that. */
	approve(id: string, said: Map<string, number> | undefined, by: string): void {
		const task = this.find(id, 'done');
		this.pay({ ...task, shares: divide(task, said) }, by);
	}

	sendBack(id: string, note: string | null, by: string): void {
		const task = this.find(id, 'done');
		const team = teamOf(task);
		for (const person of team) if (task.done_at) this.fun.dropDay(person, task.done_at);
		this.give(task, team, note ?? '', 'task sent back', by);
	}

	/** Takes a person off everything they have in hand. */
	freeAllOf(person: string, by: string): void {
		const inHand = this.sql.exec<TaskRow>("SELECT * FROM tasks WHERE state IN ('suggested', 'claimed', 'done')").toArray();
		for (const task of inHand) {
			if (task.state === 'suggested' && task.person === person) this.remove(task.id, by);
			else if (teamOf(task).includes(person)) this.leave(task, person, by);
		}
		this.sql.exec("UPDATE tasks SET reserved = NULL WHERE reserved = ? AND state IN ('open', 'claimed', 'done')", person);
	}

	/** Returns claims that ran out of time to the board, and says whether there were any. */
	expire(): boolean {
		const late = this.sql.exec<TaskRow>("SELECT * FROM tasks WHERE state = 'claimed' AND until <= ?", Date.now()).toArray();
		for (const task of late) this.free(task, 'task ran out of time', null);
		return late.length > 0;
	}

	/** The claims that are about to run out. Each one comes up once. */
	takeWarnings(): AlmostUp[] {
		return this.takeAlmostUp('warn', 'until');
	}

	/** The claimed tasks that are almost due. Each one comes up once. */
	takeReminders(): AlmostUp[] {
		return this.takeAlmostUp('remind', 'due');
	}

	private takeAlmostUp(notice: 'warn' | 'remind', end: 'until' | 'due'): AlmostUp[] {
		const now = Date.now();
		return this.sql
			.exec<TaskRow>(`UPDATE tasks SET ${notice} = NULL WHERE state = 'claimed' AND ${notice} <= ? RETURNING *`, now)
			.toArray()
			.map((task) => ({ people: teamOf(task), title: task.title, at: task[end] ?? now }))
			.filter(({ at }) => at > now);
	}

	/** When the next claim runs out or is about to, and when the next claimed task is almost due. */
	nextNotices(): (number | null)[] {
		const { ending, almostDue } = this.sql.exec<{ ending: number | null; almostDue: number | null }>("SELECT MIN(COALESCE(warn, until)) AS ending, MIN(remind) AS almostDue FROM tasks WHERE state = 'claimed'").one();
		return [ending, almostDue];
	}

	private find(id: string, ...states: TaskRow['state'][]): TaskRow {
		const task = this.sql.exec<TaskRow>('SELECT * FROM tasks WHERE id = ?', id).toArray()[0];
		if (!task || !states.includes(task.state)) throw new Refusal({ is: 'changed' });
		return task;
	}

	private findMine(id: string, person: string): TaskRow {
		const task = this.find(id, 'claimed');
		if (!teamOf(task).includes(person)) throw new Refusal({ is: 'changed' });
		return task;
	}

	/** Saves who is on a task that someone has, and returns it as it is now. */
	private saveTeam(task: TaskRow, team: string[]): TaskRow {
		const [person = null, ...helpers] = team;
		const after = { ...task, person, helpers: helpers.length > 0 ? JSON.stringify(helpers) : null };
		this.sql.exec('UPDATE tasks SET person = ?, helpers = ? WHERE id = ?', after.person, after.helpers, task.id);
		return after;
	}

	/** Takes a person off a task. It goes back to the board when nobody else is on it. */
	private leave(task: TaskRow, person: string, by: string): void {
		const others = teamOf(task).filter((other) => other !== person);
		if (others.length === 0) return this.free(task, 'task freed', by);
		this.saveTeam(task, others);
		this.note('task left', task, { by, person });
	}

	private give(task: TaskRow, team: string[], sentBack: string | null, what: Happening, by: string): void {
		const now = Date.now();
		const until = task.minutes ? now + task.minutes * MINUTE : null;
		// When the claim runs out before the task is due, the warning about that is enough.
		const remind = until && task.due && until <= task.due ? null : noticeBefore(task.due, now);
		// A task that was sent back keeps the time it was first claimed.
		const claimedAt = sentBack === null ? now : task.claimed_at;
		this.sql.exec("UPDATE tasks SET state = 'claimed', claimed_at = ?, until = ?, warn = ?, remind = ?, sent_back = ?, done_at = NULL, shares = NULL WHERE id = ?", ...[claimedAt, until, noticeBefore(until, now), remind, sentBack, task.id]);
		const given = this.saveTeam(task, team);
		for (const person of team) this.note(what, given, { by, person }, sentBack ? { said: sentBack } : {});
	}

	private free(task: TaskRow, what: Happening, by: string | null): void {
		this.sql.exec("UPDATE tasks SET state = 'open', person = NULL, helpers = NULL, claimed_at = NULL, until = NULL, sent_back = NULL, done_at = NULL, shares = NULL WHERE id = ?", task.id);
		this.note(what, task, { by });
	}

	private pay(task: TaskRow, by: string): void {
		const shares = sharesOf(showTask(task));
		if (!shares) throw new Refusal({ is: 'changed' });
		// The same source can't pay twice, so each person on a team has one of their own.
		for (const [person, amount] of shares) this.coins.add(person, amount, 'task', task.teamwork ? `${task.id}:${person}` : task.id);
		this.fun.addToGoal(sum(shares), by);
		this.sql.exec("UPDATE tasks SET state = 'paid', shares = ? WHERE id = ?", task.shares, task.id);
		for (const [person, amount] of shares) this.note('task paid', task, { by, person, amount });
	}

	/** Records what happened to a task, with the task as it was. */
	private note(what: Happening, task: TaskRow, happened: Omit<Happened, 'what' | 'about' | 'details'>, more: object = {}): void {
		const { title, icon, note, reward, golden, checked, due, minutes, reserved, teamwork } = showTask(task);
		const about = { person: task.person, ...happened };
		const helpers = teamOf(task).filter((other) => other !== about.person).map((other) => this.records.person(other).name);
		const details = { title, icon, note, reward, golden, checked, due, minutes, reserved, teamwork, helpers, template: task.template, claimedAt: time(task.claimed_at), doneAt: time(task.done_at), ...more };
		this.history.add({ what, about: task.id, ...about, details });
	}
}

const sum = (shares: Map<string, number>) => [...shares.values()].reduce((sum, amount) => sum + amount, 0);
const time = (at: number | null) => (at === null ? null : new Date(at).toISOString());
/** When to say that the time until `end` is almost up. Nothing, when it already is. */
const noticeBefore = (end: number | null, now: number) => (end && end > now ? Math.round(end - Math.min(LONGEST_WARNING, (end - now) / 4)) : null);

/** Whoever claimed a task or did it, and then their team in the order they were added. */
function teamOf({ state, person, helpers }: TaskRow): string[] {
	if (state === 'suggested' || !person) return [];
	return helpers ? [person, ...JSON.parse(helpers)] : [person];
}

/** What each person on a task gets, as JSON. Whatever someone says has to cover the whole team, and can't be more than the task pays. */
function divide(task: TaskRow, said: Map<string, number> | undefined): string | null {
	const team = teamOf(task);
	const shown = showTask(task);
	if (!said || shown.teamwork?.is !== 'chosen') return task.shares;
	if (said.size !== team.length || !team.every((person) => said.has(person))) throw new Refusal({ is: 'changed' });
	if (sum(said) > worthOf(shown)) throw new Refusal({ is: 'input' });
	return JSON.stringify(Object.fromEntries(said));
}

function showTask(task: TaskRow): Task {
	const { id, title, icon, note, reward, golden, checked, due, minutes, reserved, state, person, until, sent_back } = task;
	const [by = '', ...helpers] = teamOf(task);
	let shown: TaskState = { is: 'open' };
	if (state === 'claimed') shown = { is: 'claimed', by, helpers, until: time(until), sentBack: sent_back };
	if (state === 'done') shown = { is: 'done', by, helpers, shares: task.shares && JSON.parse(task.shares) };
	if (state === 'suggested') shown = { is: 'suggested', by: person ?? '' };
	const teamwork = task.teamwork && JSON.parse(task.teamwork);
	return { id, title, icon, note, reward, golden: golden === 1, checked: checked === 1, due: time(due), minutes, reserved, teamwork, state: shown };
}
