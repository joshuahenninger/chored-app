import type { HistoryEntry } from '../shared/api.ts';

/** Everything that can happen in a group. Records already use these names, so never rename one. */
export type Happening =
	| 'task suggested'
	| 'task added'
	| 'task edited'
	| 'task deleted'
	| 'task claimed'
	| 'task given back'
	| 'task ran out of time'
	| 'task assigned'
	| 'task freed'
	| 'task done'
	| 'task sent back'
	| 'task paid'
	| 'task missed'
	| 'template added'
	| 'template edited'
	| 'template deleted'
	| 'person added'
	| 'person edited'
	| 'person removed'
	| 'pin set'
	| 'pin removed'
	| 'invite made'
	| 'device connected'
	| 'device disconnected'
	| 'settings changed';

export interface Happened {
	what: Happening;
	/** Who did it. Nobody, when time did. */
	by: string | null;
	/** Whom it is about. */
	person?: string | null;
	/** The id of the task, template or device it is about. */
	about?: string;
	/** The coins it paid. */
	amount?: number;
	/** How things were at that moment. */
	details?: object;
}

type HistoryRow = { id: number; at: number; what: Happening; by_id: string | null; by_name: string | null; person: string | null; person_name: string | null; amount: number | null; details: string };

const TABLES = `
	CREATE TABLE IF NOT EXISTS history (
		id INTEGER PRIMARY KEY, at INTEGER NOT NULL, what TEXT NOT NULL, by_id TEXT, by_name TEXT, person TEXT, person_name TEXT,
		about TEXT, amount INTEGER, details TEXT NOT NULL
	);
	CREATE INDEX IF NOT EXISTS history_by_what ON history (what, id);
	CREATE INDEX IF NOT EXISTS history_by_person ON history (person, id);
	CREATE INDEX IF NOT EXISTS history_by_about ON history (about);
`;

const PAGE = 50;

/**
 * What happened in the group, in order. Entries are never changed or deleted. Each one copies the names
 * and details of its moment, so later changes to a person or a task don't rewrite the past.
 */
export class History {
	private readonly sql: SqlStorage;

	constructor(sql: SqlStorage) {
		this.sql = sql;
		sql.exec(TABLES);
	}

	add({ what, by, person = null, about = '', amount, details = {} }: Happened): void {
		this.sql.exec(
			`INSERT INTO history (at, what, by_id, by_name, person, person_name, about, amount, details)
			VALUES (?, ?, ?, (SELECT name FROM people WHERE id = ?), ?, (SELECT name FROM people WHERE id = ?), ?, ?, ?)`,
			...[Date.now(), what, by, by, person, person, about || null, amount ?? null, JSON.stringify(details)],
		);
	}

	/** Tasks that were paid, newest first. A person sees their own. With no person, it is everyone's, and tasks that were missed. */
	finished(person: string | null, before: number): HistoryEntry[] {
		return this.sql
			.exec<HistoryRow>(
				`SELECT * FROM history WHERE id < ? AND (what = 'task paid' OR (what = 'task missed' AND ? IS NULL)) AND (? IS NULL OR person = ?)
				ORDER BY id DESC LIMIT ${PAGE}`,
				...[before, person, person, person],
			)
			.toArray()
			.map(({ id, at, what, by_id, by_name, person, person_name, amount, details }) => {
				const { title, doneAt }: { title: string; doneAt?: string } = JSON.parse(details);
				return {
					id,
					at: doneAt ?? new Date(at).toISOString(),
					title,
					isMissed: what === 'task missed',
					person: person_name,
					approvedBy: by_id === person ? null : by_name,
					earned: amount ?? 0,
				};
			});
	}
}
