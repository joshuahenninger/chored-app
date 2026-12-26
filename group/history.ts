import type { HistoryEntry, Role } from '../shared/api.ts';
import { worthOf } from '../shared/team.ts';

/** Everything that can happen in a group. Records already use these names, so never rename one. */
export type Happening =
	| 'task suggested'
	| 'task added'
	| 'task edited'
	| 'task deleted'
	| 'task claimed'
	| 'task joined'
	| 'task left'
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
	DROP INDEX IF EXISTS history_by_person;
	CREATE INDEX IF NOT EXISTS history_by_about ON history (about);
`;

const PAGE = 50;

/** What leaders see in the history. The ones with nothing are left out, because what comes of them shows up by itself. */
const SHOWN: Record<Happening, HistoryEntry['is'] | null> = {
	'task suggested': 'suggested',
	'task added': 'added',
	'task edited': 'edited',
	'task deleted': 'deleted',
	'task claimed': 'claimed',
	'task joined': 'joined',
	'task left': 'left',
	'task given back': 'returned',
	'task ran out of time': 'ranOut',
	'task assigned': 'assigned',
	'task freed': 'freed',
	'task done': null,
	'task sent back': 'sentBack',
	'task paid': 'paid',
	'task missed': 'missed',
	'task turned golden': null,
	'template added': 'repeatAdded',
	'template edited': 'repeatEdited',
	'template deleted': 'repeatDeleted',
	'person added': 'personAdded',
	'person edited': 'personEdited',
	'person removed': 'personRemoved',
	'pin set': 'pinSet',
	'pin removed': 'pinRemoved',
	'invite made': 'invited',
	'device connected': 'connected',
	'device disconnected': 'disconnected',
	'settings changed': 'settings',
	'extras changed': 'extras',
	'item added': 'itemAdded',
	'item edited': 'itemEdited',
	'item deleted': 'itemDeleted',
	'ticket bought': 'bought',
	'ticket used': null,
	'ticket declined': 'declined',
	'ticket given': 'given',
	'ticket refunded': 'refunded',
	'coins given': 'adjusted',
	'coins taken': 'adjusted',
	'goal set': 'goalSet',
	'goal edited': 'goalEdited',
	'goal reached': 'goalReached',
	'goal ended': 'goalEnded',
};
const LEFT_OUT = Object.entries(SHOWN).flatMap(([what, is]) => (is ? [] : `'${what}'`)).join(', ');
/** What someone added, changed or deleted, along with what it is worth. */
const WITH_WORTH = /^(task (added|edited|deleted)|template .*|item .*|goal .*)$/;

/** The parts of an entry's details that leaders see. */
interface Details {
	title?: string;
	note?: string | null;
	icon?: string | null;
	/** What kind of device it was. */
	about?: string;
	helpers?: string[];
	doneAt?: string;
	reward?: number;
	golden?: boolean;
	price?: number;
	amount?: number;
	/** What a change found. */
	before?: Details;
	name?: string;
	role?: Role;
	/** The name and the role that a person had before a change. */
	was?: string;
	wasRole?: Role;
}

const worthIn = ({ price, amount, reward, golden = false }: Details) => price ?? amount ?? (reward === undefined ? undefined : worthOf({ reward, golden }));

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

	/** What leaders see, newest first. A repeating task that adds its next one isn't news. */
	shown(before: number): HistoryEntry[] {
		return this.sql
			.exec<HistoryRow>(
				// The plus keeps SQLite off the index for `what`. With that, it would read every entry to put them in order.
				`SELECT * FROM history WHERE id < ? AND +what NOT IN (${LEFT_OUT}) AND NOT (+what = 'task added' AND by_id IS NULL) ORDER BY id DESC LIMIT ${PAGE}`,
				before,
			)
			.toArray()
			.map(show);
	}
}

function show({ id, at, what, by_id, by_name, person, person_name, amount, details }: HistoryRow): HistoryEntry {
	const { title, note, icon, about, helpers = [], doneAt, before, name, role, was, wasRole, ...rest }: Details = JSON.parse(details);
	const isNewRole = what === 'person edited' && wasRole !== undefined && wasRole !== role;
	const now = WITH_WORTH.test(what) ? worthIn(rest) : undefined;
	const old = before && worthIn(before);
	const [oldName, newName] = what === 'person edited' ? [was, name] : [before?.title, title];
	return {
		id,
		at: (what === 'task paid' && doneAt) || new Date(at).toISOString(),
		is: isNewRole ? (role === 'leader' ? 'madeLeader' : 'madeMember') : (SHOWN[what] ?? 'adjusted'),
		title: title ?? note ?? about ?? null,
		icon: icon ?? null,
		person: person_name,
		helpers,
		by: by_id === person ? null : by_name,
		amount: amount ?? 0,
		was: oldName !== undefined && oldName !== newName ? oldName : null,
		worth: now === undefined ? null : { now, before: old === undefined || old === now ? null : old },
	};
}
