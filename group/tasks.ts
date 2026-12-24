import type { Settings, Task, TaskState } from '../shared/api.ts';
import type { TaskDetails } from './input.ts';
import type { PersonRow, Records } from './records.ts';
import { Refusal } from './refusal.ts';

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
	state: 'suggested' | 'open' | 'claimed' | 'done' | 'paid';
	/** Who suggested it, claimed it, or did it, going by its state. */
	person: string | null;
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

/** The board and the coins. Every change checks and saves without waiting, so two people can't both win. */
export class Tasks {
	private readonly sql: SqlStorage;
	private readonly records: Records;

	constructor(sql: SqlStorage, records: Records) {
		this.sql = sql;
		this.records = records;
		sql.exec(TABLES);
	}

	/** The tasks that a person sees. A suggestion shows only to leaders and to whoever made it. */
	board({ id, role }: PersonRow): Task[] {
		return this.sql
			.exec<TaskRow>("SELECT * FROM tasks WHERE state != 'paid' AND (state != 'suggested' OR person = ? OR ?) ORDER BY due IS NULL, due, added, rowid", id, role === 'leader' ? 1 : 0)
			.toArray()
			.map(showTask);
	}

	/** The latest reward for each task name, newest first. */
	recent(): { title: string; reward: number }[] {
		return this.sql
			.exec<{ title: string; reward: number; latest: number }>(
				"SELECT title, reward, MAX(added) AS latest FROM tasks WHERE state != 'suggested' GROUP BY title COLLATE NOCASE ORDER BY latest DESC LIMIT 100",
			)
			.toArray()
			.map(({ title, reward }) => ({ title, reward }));
	}

	balance(person: string): number {
		return this.sql.exec<{ sum: number }>('SELECT COALESCE(SUM(amount), 0) AS sum FROM coins WHERE person = ?', person).one().sum;
	}

	settings(): Settings {
		return { checked: this.records.fact('checked') !== 'no', reward: Number(this.records.fact('reward') ?? 5) };
	}

	saveSettings({ checked, reward }: Settings): void {
		this.records.setFact('checked', checked ? 'yes' : 'no');
		this.records.setFact('reward', String(reward));
	}

	add(details: TaskDetails): void {
		this.insert(details, 'open', null);
	}

	suggest(title: string, note: string | null, person: string): void {
		const { checked, reward } = this.settings();
		this.insert({ title, note, reward, checked, due: null, minutes: null, reserved: null }, 'suggested', person);
	}

	private insert({ title, note, reward, checked, due, minutes, reserved }: TaskDetails, state: TaskRow['state'], person: string | null): void {
		this.sql.exec(
			'INSERT INTO tasks (id, title, note, reward, checked, due, minutes, reserved, state, person, added) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
			...[crypto.randomUUID(), title, note, reward, checked ? 1 : 0, due, minutes, reserved, state, person, Date.now()],
		);
	}

	/** Changes a task that nobody has claimed. A suggestion joins the board this way. */
	edit(id: string, { title, note, reward, checked, due, minutes, reserved }: TaskDetails): void {
		this.find(id, 'open', 'suggested');
		this.sql.exec(
			"UPDATE tasks SET title = ?, note = ?, reward = ?, checked = ?, due = ?, minutes = ?, reserved = ?, state = 'open', person = NULL WHERE id = ?",
			...[title, note, reward, checked ? 1 : 0, due, minutes, reserved, id],
		);
	}

	remove(id: string): void {
		this.find(id, 'open', 'suggested');
		this.sql.exec('DELETE FROM tasks WHERE id = ?', id);
	}

	claim(id: string, person: string): void {
		const task = this.find(id, 'open', 'claimed', 'done');
		if (task.state !== 'open') throw new Refusal(task.person && task.person !== person ? { is: 'taken', by: this.records.person(task.person).name } : { is: 'changed' });
		if (task.reserved && task.reserved !== person) throw new Refusal({ is: 'notAllowed' });
		this.give(task, person, null);
	}

	/** Gives a task to a person, or back to the board. */
	assign(id: string, person: string | null): void {
		const task = this.find(id, 'open', 'claimed');
		if (person) this.give(task, person, null);
		else this.free(id);
	}

	giveBack(id: string, person: string): void {
		this.findMine(id, person);
		this.free(id);
	}

	/** Finishes a claimed task. It pays now, unless a leader has to check it. */
	finish(id: string, { id: person, role }: PersonRow): void {
		const task = this.findMine(id, person);
		this.sql.exec("UPDATE tasks SET state = 'done', done_at = ?, until = NULL, sent_back = NULL WHERE id = ?", Date.now(), id);
		// A leader could approve their own task anyway.
		if (!task.checked || role === 'leader') this.pay(task);
	}

	approve(id: string): void {
		this.pay(this.find(id, 'done'));
	}

	sendBack(id: string, note: string | null): void {
		const task = this.find(id, 'done');
		if (task.person) this.give(task, task.person, note ?? '');
	}

	/** Returns everything a person has in hand to the board. */
	freeAllOf(person: string): void {
		this.sql.exec("DELETE FROM tasks WHERE state = 'suggested' AND person = ?", person);
		this.sql.exec("UPDATE tasks SET reserved = NULL WHERE reserved = ? AND state != 'paid'", person);
		for (const { id } of this.sql.exec<{ id: string }>("SELECT id FROM tasks WHERE state IN ('claimed', 'done') AND person = ?", person).toArray()) this.free(id);
	}

	/** Returns claims that ran out of time to the board, and says whether there were any. */
	expire(): boolean {
		const late = this.sql.exec<{ id: string }>("SELECT id FROM tasks WHERE state = 'claimed' AND until <= ?", Date.now()).toArray();
		for (const { id } of late) this.free(id);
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

	private give({ id, minutes }: TaskRow, person: string, sentBack: string | null): void {
		const until = minutes ? Date.now() + minutes * MINUTE : null;
		this.sql.exec("UPDATE tasks SET state = 'claimed', person = ?, until = ?, sent_back = ?, done_at = NULL WHERE id = ?", person, until, sentBack, id);
	}

	private free(id: string): void {
		this.sql.exec("UPDATE tasks SET state = 'open', person = NULL, until = NULL, sent_back = NULL, done_at = NULL WHERE id = ?", id);
	}

	private pay({ id, person, reward }: TaskRow): void {
		this.sql.exec("INSERT INTO coins VALUES (?, ?, ?, ?, 'task', ?)", crypto.randomUUID(), person, reward, Date.now(), id);
		this.sql.exec("UPDATE tasks SET state = 'paid' WHERE id = ?", id);
	}
}

const time = (at: number | null) => (at === null ? null : new Date(at).toISOString());

function showTask({ id, title, note, reward, checked, due, minutes, reserved, state, person, until, sent_back }: TaskRow): Task {
	const by = person ?? '';
	const states: Record<TaskRow['state'], TaskState> = {
		suggested: { is: 'suggested', by },
		open: { is: 'open' },
		claimed: { is: 'claimed', by, until: time(until), sentBack: sent_back },
		done: { is: 'done', by },
		paid: { is: 'done', by },
	};
	return { id, title, note, reward, checked: checked === 1, due: time(due), minutes, reserved, state: states[state] };
}
