/** What each table is called in the download, and the columns that stay out because they open or guard something. */
const TABLES: Record<string, string[]> = {
	people: ['pin', 'pin_misses', 'pin_wait'],
	devices: ['secret', 'signed_out', 'acting', 'acting_until', 'push'],
	tasks: [],
	templates: [],
	remembered: [],
	coins: [],
	items: [],
	tickets: [],
	goals: [],
	days: [],
	history: [],
	pictures: [],
};
const SECRET_FACTS = ['usedKey', 'pushKey'];
/** The columns that hold a moment. */
const TIMES = ['added', 'at', 'removed', 'seen', 'due', 'until', 'warn', 'remind', 'claimed_at', 'done_at', 'next', 'next_due', 'latest', 'bought', 'asked', 'reached', 'ended'];
/** The columns that hold JSON. Only some groups have `shares`, with what each person got for a task whose reward was divided. */
const NESTED = ['details', 'schedule', 'teamwork', 'helpers', 'shares'];
const DAY = 86_400_000;

function readable(column: string, value: SqlStorageValue): unknown {
	if (value instanceof ArrayBuffer) {
		let characters = '';
		for (const byte of new Uint8Array(value)) characters += String.fromCharCode(byte);
		return `data:image/jpeg;base64,${btoa(characters)}`;
	}
	if (typeof value === 'number' && TIMES.includes(column)) return new Date(value).toISOString();
	if (typeof value === 'number' && column === 'day') return new Date(value * DAY).toISOString().slice(0, 10);
	if (typeof value === 'string' && NESTED.includes(column)) return JSON.parse(value);
	return value;
}

/** Everything the group knows, except what would let someone in. */
export function exportAll(sql: SqlStorage): Record<string, unknown> {
	const facts = sql.exec<{ name: string; value: string }>('SELECT * FROM facts').toArray();
	const all: Record<string, unknown> = {
		app: 'Chored',
		exported: new Date().toISOString(),
		settings: Object.fromEntries(facts.filter(({ name }) => !SECRET_FACTS.includes(name)).map(({ name, value }) => [name, name === 'extras' ? JSON.parse(value) : value])),
	};
	for (const [table, hidden] of Object.entries(TABLES)) {
		all[table] = sql
			.exec(`SELECT * FROM ${table}`)
			.toArray()
			.map((row) => Object.fromEntries(Object.entries(row).flatMap(([column, value]) => (hidden.includes(column) ? [] : [[column, readable(column, value)]]))));
	}
	return all;
}
