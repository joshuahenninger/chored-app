import type { RememberedTask, Settings, Task, TaskState } from '../shared/api.ts';
import type { Happening, Happened, History } from './history.ts';
import type { TaskDetails } from './input.ts';
import type { PersonRow, Records } from './records.ts';
import { Refusal } from './refusal.ts';
import { addColumns } from './tables.ts';

type TaskRow = {
	id: string;
	title: string;
	note: string | null;
	reward: number;
	checked: number;
	due: number | null;
	/** How long someone has after claiming it. */
	minutes: number | null;
	/** The only person who may claim it. */
	reserved: string | null;
	/** The template that added it. */
	template: string | null;
	state: 'suggested' | 'open' | 'claimed' | 'done' | 'paid' | 'missed';
	/** Who suggested it, claimed it, or did it, going by its state. */
	person: string | null;
	claimed_at: number | null;
	/** When a claim runs out. */
	until: number | null;
	/** What a leader said when they sent it back. */
	sent_back: string | null;
	done_at: number | null;
	added: number;
};

const TABLES = `
	CREATE TABLE IF NOT EXISTS tasks (
		id TEXT PRIMARY KEY, title TEXT NOT NULL, note TEXT, reward INTEGER NOT NULL, checked INTEGER NOT NULL,
		due INTEGER, minutes INTEGER, reserved TEXT, state TEXT NOT NULL, person TEXT, until INTEGER, sent_back TEXT,
		done_at INTEGER, added INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS tasks_by_state ON tasks (state);
	CREATE TABLE IF NOT EXISTS coins (
		id TEXT PRIMARY KEY, person TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL, why TEXT NOT NULL, source TEXT,
		UNIQUE (why, source)
	);
	CREATE INDEX IF NOT EXISTS coins_by_person ON coins (person);
`;

const MINUTE = 60_000;

/**
 * The board and the coins. Every change checks and saves without waiting, so two people can't both win.
 * `by` is always the id of whoever asked for the change.
 */
export class Tasks {
	private readonly sql: SqlStorage;
	private readonly records: Records;
	private readonly history: History;

	constructor(sql: SqlStorage, records: Records, history: History) {
		this.sql = sql;
		this.records = records;
		this.history = history;
		sql.exec(TABLES);
		addColumns(sql, 'tasks', { template: 'TEXT', claimed_at: 'INTEGER' });
	}

	/** The tasks that a person sees. A suggestion shows only to leaders and to whoever made it. */
	board({ id, role }: PersonRow): Task[] {
		return this.sql
			.exec<TaskRow>(
				"SELECT * FROM tasks WHERE state IN ('open', 'claimed', 'done') OR (state = 'suggested' AND (person = ? OR ?)) ORDER BY due IS NULL, due, added, rowid",
				...[id, role === 'leader' ? 1 : 0],
			)
			.toArray()
			.map(showTask);
	}

	/** How each task name was last set up, newest first. */
	remembered(): RememberedTask[] {
		return this.sql
			.exec<TaskRow & { latest: number }>("SELECT *, MAX(added) AS latest FROM tasks WHERE state != 'suggested' GROUP BY title COLLATE NOCASE ORDER BY latest DESC LIMIT 100")
			.toArray()
			.map(({ title, note, reward, checked, minutes, reserved }) => ({ title, note, reward, checked: checked === 1, minutes, reserved }));
	}

	balance(person: string): number {
		return this.sql.exec<{ sum: number }>('SELECT COALESCE(SUM(amount), 0) AS sum FROM coins WHERE person = ?', person).one().sum;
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
		this.insert(id, { title, note, ...this.settings(), due: null, minutes: null, reserved: null }, 'suggested', by, null);
		this.note('task suggested', this.find(id, 'suggested'), { by });
	}

	private insert(id: string, details: TaskDetails, state: TaskRow['state'], person: string | null, template: string | null): void {
		const { title, note, reward, checked, due, minutes, reserved } = details;
		this.sql.exec(
			'INSERT INTO tasks (id, title, note, reward, checked, due, minutes, reserved, state, person, template, added) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
			...[id, title, note, reward, checked ? 1 : 0, due, minutes, reserved, state, person, template, Date.now()],
		);
	}

	/** Changes a task that nobody has claimed. A suggestion joins the board this way. */
	edit(id: string, { title, note, reward, checked, due, minutes, reserved }: TaskDetails, by: string): void {
		const before = this.find(id, 'open', 'suggested');
		this.sql.exec(
			"UPDATE tasks SET title = ?, note = ?, reward = ?, checked = ?, due = ?, minutes = ?, reserved = ?, state = 'open', person = NULL WHERE id = ?",
			...[title, note, reward, checked ? 1 : 0, due, minutes, reserved, id],
		);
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
		this.give(task, by, null, 'task claimed', by);
	}

	/** Gives a task to a person, or back to the board. */
	assign(id: string, person: string | null, by: string): void {
		const task = this.find(id, 'open', 'claimed');
		if (person) this.give(task, person, null, 'task assigned', by);
		else this.free(task, 'task freed', by);
	}

	giveBack(id: string, by: string): void {
		this.free(this.findMine(id, by), 'task given back', by);
	}

	/** Finishes a claimed task. It pays now, unless a leader has to check it. */
	finish(id: string, { id: by, role }: PersonRow): void {
		this.findMine(id, by);
		this.sql.exec("UPDATE tasks SET state = 'done', done_at = ?, until = NULL, sent_back = NULL WHERE id = ?", Date.now(), id);
		const task = this.find(id, 'done');
		this.note('task done', task, { by });
		// A leader could approve their own task anyway.
		if (!task.checked || role === 'leader') this.pay(task, by);
	}

	approve(id: string, by: string): void {
		this.pay(this.find(id, 'done'), by);
	}

	sendBack(id: string, note: string | null, by: string): void {
		const task = this.find(id, 'done');
		if (task.person) this.give(task, task.person, note ?? '', 'task sent back', by);
	}

	/** Returns everything a person has in hand to the board. */
	freeAllOf(person: string, by: string): void {
		const theirs = this.sql.exec<TaskRow>("SELECT * FROM tasks WHERE person = ? AND state IN ('suggested', 'claimed', 'done')", person).toArray();
		for (const task of theirs) {
			if (task.state === 'suggested') this.remove(task.id, by);
			else this.free(task, 'task freed', by);
		}
		this.sql.exec("UPDATE tasks SET reserved = NULL WHERE reserved = ? AND state IN ('open', 'claimed', 'done')", person);
	}

	/** Returns claims that ran out of time to the board, and says whether there were any. */
	expire(): boolean {
		const late = this.sql.exec<TaskRow>("SELECT * FROM tasks WHERE state = 'claimed' AND until <= ?", Date.now()).toArray();
		for (const task of late) this.free(task, 'task ran out of time', null);
		return late.length > 0;
	}

	/** When the next claim runs out. */
	nextExpiry(): number | null {
		return this.sql.exec<{ next: number | null }>("SELECT MIN(until) AS next FROM tasks WHERE state = 'claimed'").one().next;
	}

	private find(id: string, ...states: TaskRow['state'][]): TaskRow {
		const task = this.sql.exec<TaskRow>('SELECT * FROM tasks WHERE id = ?', id).toArray()[0];
		if (!task || !states.includes(task.state)) throw new Refusal({ is: 'changed' });
		return task;
	}

	private findMine(id: string, person: string): TaskRow {
		const task = this.find(id, 'claimed');
		if (task.person !== person) throw new Refusal({ is: 'changed' });
		return task;
	}

	private give(task: TaskRow, person: string, sentBack: string | null, what: Happening, by: string): void {
		const now = Date.now();
		const until = task.minutes ? now + task.minutes * MINUTE : null;
		// A task that was sent back keeps the time it was first claimed.
		const claimedAt = sentBack === null ? now : task.claimed_at;
		this.sql.exec("UPDATE tasks SET state = 'claimed', person = ?, claimed_at = ?, until = ?, sent_back = ?, done_at = NULL WHERE id = ?", person, claimedAt, until, sentBack, task.id);
		this.note(what, task, { by, person }, sentBack ? { said: sentBack } : {});
	}

	private free(task: TaskRow, what: Happening, by: string | null): void {
		this.sql.exec("UPDATE tasks SET state = 'open', person = NULL, claimed_at = NULL, until = NULL, sent_back = NULL, done_at = NULL WHERE id = ?", task.id);
		this.note(what, task, { by });
	}

	private pay(task: TaskRow, by: string): void {
		this.sql.exec("INSERT INTO coins VALUES (?, ?, ?, ?, 'task', ?)", crypto.randomUUID(), task.person, task.reward, Date.now(), task.id);
		this.sql.exec("UPDATE tasks SET state = 'paid' WHERE id = ?", task.id);
		this.note('task paid', task, { by, amount: task.reward });
	}

	/** Records what happened to a task, with the task as it was. */
	private note(what: Happening, task: TaskRow, happened: Omit<Happened, 'what' | 'about' | 'details'>, more: object = {}): void {
		const { id, title, note, reward, checked, due, minutes, template, person, claimed_at, done_at } = task;
		const details = { title, note, reward, checked: checked === 1, due: time(due), minutes, template, claimedAt: time(claimed_at), doneAt: time(done_at), ...more };
		this.history.add({ what, about: id, person, ...happened, details });
	}
}

const time = (at: number | null) => (at === null ? null : new Date(at).toISOString());

function showTask({ id, title, note, reward, checked, due, minutes, reserved, state, person, until, sent_back }: TaskRow): Task {
	const by = person ?? '';
	let shown: TaskState = { is: 'open' };
	if (state === 'claimed') shown = { is: 'claimed', by, until: time(until), sentBack: sent_back };
	if (state === 'suggested' || state === 'done') shown = { is: state, by };
	return { id, title, note, reward, checked: checked === 1, due: time(due), minutes, reserved, state: shown };
}
