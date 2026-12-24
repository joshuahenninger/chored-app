import { Refusal } from './refusal.ts';
import { addColumns } from './tables.ts';

const TABLES = `
	CREATE TABLE IF NOT EXISTS coins (
		id TEXT PRIMARY KEY, person TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL, why TEXT NOT NULL, source TEXT,
		UNIQUE (why, source)
	);
	CREATE INDEX IF NOT EXISTS coins_by_person ON coins (person);
	CREATE INDEX IF NOT EXISTS coins_by_time ON coins (at);
`;

/** Everyone's coins. Entries are never changed or deleted. Each one keeps the balance it left, so reading a balance takes one row. */
export class Coins {
	private readonly sql: SqlStorage;

	constructor(sql: SqlStorage) {
		this.sql = sql;
		sql.exec(TABLES);
		if (addColumns(sql, 'coins', { balance: 'INTEGER' })) {
			sql.exec('UPDATE coins SET balance = (SELECT SUM(amount) FROM coins AS earlier WHERE earlier.person = coins.person AND earlier.rowid <= coins.rowid)');
		}
	}

	balance(person: string): number {
		return this.sql.exec<{ balance: number }>('SELECT balance FROM coins WHERE person = ? ORDER BY rowid DESC LIMIT 1', person).toArray()[0]?.balance ?? 0;
	}

	/** Gives coins, or takes them when the amount is below zero. The same source can't count twice for the same reason. */
	add(person: string, amount: number, why: 'task' | 'purchase' | 'refund' | 'adjustment', source: string): void {
		const balance = this.balance(person) + amount;
		if (amount < 0 && balance < 0) throw new Refusal({ is: 'coins' });
		this.sql.exec(
			'INSERT INTO coins (id, person, amount, at, why, source, balance) VALUES (?, ?, ?, ?, ?, ?, ?)',
			...[crypto.randomUUID(), person, amount, Date.now(), why, source, balance],
		);
	}

	/** What each person earned from tasks since a moment. */
	earnedSince(start: number): Map<string, number> {
		const rows = this.sql.exec<{ person: string; sum: number }>("SELECT person, SUM(amount) AS sum FROM coins WHERE at >= ? AND why = 'task' GROUP BY person", start).toArray();
		return new Map(rows.map(({ person, sum }) => [person, sum]));
	}
}
