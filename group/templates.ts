import type { Schedule, Template } from '../shared/api.ts';
import type { History } from './history.ts';
import type { TemplateDetails } from './input.ts';
import { Refusal } from './refusal.ts';
import { firstTurn, nextTurn, type Turn } from './schedule.ts';
import { addColumns } from './tables.ts';
import type { Tasks } from './tasks.ts';

type TemplateRow = {
	id: string;
	title: string;
	icon: string | null;
	note: string | null;
	reward: number;
	checked: number;
	minutes: number | null;
	reserved: string | null;
	/** JSON. */
	teamwork: string | null;
	/** JSON. */
	schedule: string;
	missed: Template['missed'];
	/** When it adds its next task, and when that one is due. */
	next: number;
	next_due: number | null;
	added: number;
};

const TABLES = `
	CREATE TABLE IF NOT EXISTS templates (
		id TEXT PRIMARY KEY, title TEXT NOT NULL, note TEXT, reward INTEGER NOT NULL, checked INTEGER NOT NULL, minutes INTEGER,
		reserved TEXT, schedule TEXT NOT NULL, missed TEXT NOT NULL, next INTEGER NOT NULL, next_due INTEGER, added INTEGER NOT NULL
	);
`;

/** The tasks that repeat, and when each one is next. */
export class Templates {
	private readonly sql: SqlStorage;
	private readonly tasks: Tasks;
	private readonly history: History;
	private readonly zone: () => string;

	constructor(sql: SqlStorage, tasks: Tasks, history: History, zone: () => string) {
		this.sql = sql;
		this.tasks = tasks;
		this.history = history;
		this.zone = zone;
		sql.exec(TABLES);
		addColumns(sql, 'templates', { icon: 'TEXT', teamwork: 'TEXT' });
	}

	list(): Template[] {
		return this.rows().map(({ id, title, icon, note, reward, checked, minutes, reserved, teamwork, schedule, missed, next }) => {
			return { id, title, icon, note, reward, checked: checked === 1, minutes, reserved, teamwork: teamwork && JSON.parse(teamwork), schedule: JSON.parse(schedule), missed, next: new Date(next).toISOString() };
		});
	}

	add(details: TemplateDetails, by: string): void {
		const id = crypto.randomUUID();
		this.save(id, details, firstTurn(details.schedule, Date.now(), this.zone()));
		this.history.add({ what: 'template added', by, person: details.reserved, about: id, details });
	}

	/** Changes the tasks a template adds from now on. The ones it already added stay as they are. */
	edit(id: string, details: TemplateDetails, by: string): void {
		const { title, reward } = this.find(id);
		this.save(id, details, nextTurn(details.schedule, Date.now(), this.zone()));
		this.history.add({ what: 'template edited', by, person: details.reserved, about: id, details: { ...details, before: { title, reward } } });
	}

	remove(id: string, by: string): void {
		const { title, icon, reward } = this.find(id);
		this.sql.exec('DELETE FROM templates WHERE id = ?', id);
		this.history.add({ what: 'template deleted', by, about: id, details: { title, icon, reward } });
	}

	/** Opens a person's own templates to anyone. */
	freeAllOf(person: string): void {
		this.sql.exec('UPDATE templates SET reserved = NULL WHERE reserved = ?', person);
	}

	/** Works out every next turn again, for a group that changed its time zone. */
	reschedule(): void {
		for (const { id, schedule } of this.rows()) this.setNext(id, nextTurn(JSON.parse(schedule), Date.now(), this.zone()));
	}

	/** Adds every task whose turn has come, and says whether there were any. */
	run(): boolean {
		const now = Date.now();
		const ready = this.rows().filter(({ next }) => next <= now);
		for (const template of ready) {
			const { id, title, icon, note, reward, minutes, missed } = template;
			const schedule: Schedule = JSON.parse(template.schedule);
			const teamwork = template.teamwork && JSON.parse(template.teamwork);
			const turns: Turn[] = [];
			let turn: Turn = { at: template.next, due: template.next_due };
			while (turn.at <= now) {
				turns.push(turn);
				turn = nextTurn(schedule, turn.at, this.zone());
			}
			if (missed === 'replace') this.tasks.miss(id);
			for (const { at, due } of missed === 'replace' ? turns.slice(-1) : turns) {
				this.tasks.addScheduled(id, at, { title, icon, note, reward, golden: false, checked: template.checked === 1, minutes, reserved: template.reserved, teamwork, due });
			}
			this.setNext(id, turn);
		}
		return ready.length > 0;
	}

	/** When the next task shows up. */
	nextRun(): number | null {
		return this.sql.exec<{ next: number | null }>('SELECT MIN(next) AS next FROM templates').one().next;
	}

	private rows(): TemplateRow[] {
		return this.sql.exec<TemplateRow>('SELECT * FROM templates ORDER BY next, added').toArray();
	}

	private find(id: string): TemplateRow {
		const template = this.sql.exec<TemplateRow>('SELECT * FROM templates WHERE id = ?', id).toArray()[0];
		if (!template) throw new Refusal({ is: 'changed' });
		return template;
	}

	private setNext(id: string, { at, due }: Turn): void {
		this.sql.exec('UPDATE templates SET next = ?, next_due = ? WHERE id = ?', at, due, id);
	}

	private save(id: string, { title, icon, note, reward, checked, minutes, reserved, teamwork, schedule, missed }: TemplateDetails, { at, due }: Turn): void {
		this.sql.exec(
			`INSERT INTO templates (id, title, icon, note, reward, checked, minutes, reserved, teamwork, schedule, missed, next, next_due, added) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (id) DO UPDATE SET title = excluded.title, icon = excluded.icon, note = excluded.note, reward = excluded.reward, checked = excluded.checked,
			minutes = excluded.minutes, reserved = excluded.reserved, teamwork = excluded.teamwork, schedule = excluded.schedule, missed = excluded.missed, next = excluded.next, next_due = excluded.next_due`,
			...[id, title, icon, note, reward, checked ? 1 : 0, minutes, reserved, teamwork && JSON.stringify(teamwork), JSON.stringify(schedule), missed, at, due, Date.now()],
		);
	}
}
