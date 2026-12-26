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
	| 'settings changed'
	| 'item added'
	| 'item edited'
	| 'item deleted'
	| 'ticket bought'
	| 'ticket used'
	| 'ticket declined'
	| 'ticket given'
	| 'ticket refunded'
	| 'coins given'
	| 'coins taken'
	| 'task turned golden'
	| 'extras changed'
	| 'goal set'
	| 'goal edited'
	| 'goal reached'
	| 'goal ended';

export interface Happened {
	what: Happening;
	/** Who did it. Nobody, when time did. */
	by: string | null;
	/** Whom it is about. */
	person?: string | null;
	/** The id of the task, template, device, item, ticket or goal it is about. */
	about?: string;
	/** The coins it gave the person. It is below zero when it took some. */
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

/** What people see in their history. A missed task shows only to leaders. */
const SHOWN: Partial<Record<Happening, HistoryEntry['is']>> = {
	'task paid': 'paid',
	'task missed': 'missed',
	'ticket bought': 'bought',
	'ticket given': 'given',
	'ticket refunded': 'refunded',
	'coins given': 'adjusted',
	'coins taken': 'adjusted',
};
const SHOWN_NAMES = Object.keys(SHOWN).map((what) => `'${what}'`).join(', ');

/**
 * What happened in the group, in order. Entries are never changed or deleted. Each one copies the names
 * and details of its moment, so later changes to a person or a task don't rewrite the past.
 */
export class History {
	private readonly sql: SqlStorage;
	private readonly onAdd: (happened: Happened) => void;

	constructor(sql: SqlStorage, onAdd: (happened: Happened) => void) {
		this.sql = sql;
		this.onAdd = onAdd;
		sql.exec(TABLES);
	}

	add(happened: Happened): void {
		const { what, by, person = null, about = '', amount, details = {} } = happened;
		this.sql.exec(
			`INSERT INTO history (at, what, by_id, by_name, person, person_name, about, amount, details)
			VALUES (?, ?, ?, (SELECT name FROM people WHERE id = ?), ?, (SELECT name FROM people WHERE id = ?), ?, ?, ?)`,
			...[Date.now(), what, by, by, person, person, about || null, amount ?? null, JSON.stringify(details)],
		);
		this.onAdd(happened);
	}

	/** What people see, newest first. A person sees their own. With no person, it is everyone's. */
	shown(person: string | null, before: number): HistoryEntry[] {
		const whose = person ? "person = ? AND what != 'task missed' AND" : '';
		return this.sql
			.exec<HistoryRow>(
				`SELECT * FROM history WHERE ${whose} id < ? AND what IN (${SHOWN_NAMES})
				ORDER BY id DESC LIMIT ${PAGE}`,
				...(person ? [person, before] : [before]),
			)
			.toArray()
			.map(({ id, at, what, by_id, by_name, person, person_name, amount, details }) => {
				const { title, note, icon, doneAt }: { title?: string; note?: string | null; icon?: string | null; doneAt?: string } = JSON.parse(details);
				return {
					id,
					at: doneAt ?? new Date(at).toISOString(),
					is: SHOWN[what] ?? 'adjusted',
					title: title ?? note ?? null,
					icon: icon ?? null,
					person: person_name,
					by: by_id === person ? null : by_name,
					amount: amount ?? 0,
				};
			});
	}
}
