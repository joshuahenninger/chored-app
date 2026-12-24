import { Refusal } from './refusal.ts';

const TABLES = `
	CREATE TABLE IF NOT EXISTS coins (
		id TEXT PRIMARY KEY, person TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL, why TEXT NOT NULL, source TEXT,
		UNIQUE (why, source)
	);
	CREATE INDEX IF NOT EXISTS coins_by_person ON coins (person);
`;

/** Everyone's coins. Entries are never changed or deleted, and a balance is the sum of a person's entries. */
export class Coins {
	private readonly sql: SqlStorage;

	constructor(sql: SqlStorage) {
		this.sql = sql;
		sql.exec(TABLES);
	}

	balance(person: string): number {
		return this.sql.exec<{ sum: number }>('SELECT COALESCE(SUM(amount), 0) AS sum FROM coins WHERE person = ?', person).one().sum;
	}

	/** Gives coins, or takes them when the amount is below zero. The same source can't count twice for the same reason. */
	add(person: string, amount: number, why: 'task' | 'purchase' | 'refund' | 'adjustment', source: string): void {
		if (amount < 0 && this.balance(person) + amount < 0) throw new Refusal({ is: 'coins' });
		this.sql.exec('INSERT INTO coins VALUES (?, ?, ?, ?, ?, ?)', crypto.randomUUID(), person, amount, Date.now(), why, source);
	}
}
