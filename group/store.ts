import type { StoreItem, Ticket } from '../shared/api.ts';
import type { Coins } from './coins.ts';
import type { Happening, History } from './history.ts';
import type { ItemDetails } from './input.ts';
import type { PersonRow } from './records.ts';
import { Refusal } from './refusal.ts';
import { weekStart } from './schedule.ts';

type ItemRow = {
	id: string;
	title: string;
	note: string | null;
	icon: string | null;
	price: number;
	/** How many are left. Nothing, when it never runs out. */
	stock: number | null;
	/** How many each person can buy a week. */
	weekly: number | null;
	added: number;
};

type TicketRow = {
	id: string;
	person: string;
	item: string;
	// The item as it was when they bought it.
	title: string;
	note: string | null;
	icon: string | null;
	paid: number;
	state: 'pocket' | 'asked' | 'given' | 'refunded';
	/** Whether a leader said "not today" the last time. */
	declined: number;
	bought: number;
	asked: number | null;
};

const TABLES = `
	CREATE TABLE IF NOT EXISTS items (
		id TEXT PRIMARY KEY, title TEXT NOT NULL, note TEXT, icon TEXT, price INTEGER NOT NULL, stock INTEGER, weekly INTEGER, added INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS tickets (
		id TEXT PRIMARY KEY, person TEXT NOT NULL, item TEXT NOT NULL, title TEXT NOT NULL, note TEXT, icon TEXT, paid INTEGER NOT NULL,
		state TEXT NOT NULL, declined INTEGER NOT NULL DEFAULT 0, bought INTEGER NOT NULL, asked INTEGER
	);
	CREATE INDEX IF NOT EXISTS tickets_by_person ON tickets (person, item, bought);
	CREATE INDEX IF NOT EXISTS tickets_by_state ON tickets (state);
`;

/** What leaders stock, and the tickets people buy. Every change checks and saves without waiting. */
export class Store {
	private readonly sql: SqlStorage;
	private readonly coins: Coins;
	private readonly history: History;
	private readonly zone: () => string;

	constructor(sql: SqlStorage, coins: Coins, history: History, zone: () => string) {
		this.sql = sql;
		this.coins = coins;
		this.history = history;
		this.zone = zone;
		sql.exec(TABLES);
	}

	/** The items, cheapest first, with how many of each this person bought this week. */
	items(person: string): StoreItem[] {
		return this.sql
			.exec<ItemRow>('SELECT * FROM items ORDER BY price, added, rowid')
			.toArray()
			.map(({ added: _, ...item }) => ({ ...item, bought: item.weekly === null ? 0 : this.boughtThisWeek(item.id, person) }));
	}

	/** A person's unused tickets. Leaders also see everyone's that are waiting for one. */
	tickets({ id, role }: PersonRow): Ticket[] {
		return this.sql
			.exec<TicketRow>(
				`SELECT tickets.* FROM tickets JOIN people ON people.id = tickets.person
				WHERE people.removed IS NULL AND ((person = ? AND state IN ('pocket', 'asked')) OR (state = 'asked' AND ?)) ORDER BY COALESCE(asked, bought), tickets.rowid`,
				...[id, role === 'leader' ? 1 : 0],
			)
			.toArray()
			.map(({ id, person, title, note, icon, paid, state, declined }) => ({ id, person, title, note, icon, paid, isAsked: state === 'asked', wasDeclined: declined === 1 }));
	}

	add(details: ItemDetails, by: string): void {
		const id = crypto.randomUUID();
		const { title, note, icon, price, stock, weekly } = details;
		this.sql.exec('INSERT INTO items VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, title, note, icon, price, stock, weekly, Date.now());
		this.history.add({ what: 'item added', by, about: id, details });
	}

	edit(id: string, details: ItemDetails, by: string): void {
		const before = this.item(id);
		const { title, note, icon, price, stock, weekly } = details;
		this.sql.exec('UPDATE items SET title = ?, note = ?, icon = ?, price = ?, stock = ?, weekly = ? WHERE id = ?', title, note, icon, price, stock, weekly, id);
		this.history.add({ what: 'item edited', by, about: id, details: { ...details, before: { title: before.title, price: before.price } } });
	}

	/** Takes an item out of the store. Tickets that people already bought still work. */
	remove(id: string, by: string): void {
		const { title, icon, price } = this.item(id);
		this.sql.exec('DELETE FROM items WHERE id = ?', id);
		this.history.add({ what: 'item deleted', by, about: id, details: { title, icon, price } });
	}

	/** Buys an item at the price the person saw. */
	buy(id: string, price: number, person: string): void {
		const item = this.item(id);
		if (item.price !== price) throw new Refusal({ is: 'changed' });
		if (item.stock === 0) throw new Refusal({ is: 'soldOut' });
		if (item.weekly !== null && this.boughtThisWeek(id, person) >= item.weekly) throw new Refusal({ is: 'weekLimit' });
		const ticket = crypto.randomUUID();
		this.coins.add(person, 0 - price, 'purchase', ticket);
		this.sql.exec('UPDATE items SET stock = stock - 1 WHERE id = ?', id);
		this.sql.exec(
			"INSERT INTO tickets (id, person, item, title, note, icon, paid, state, bought) VALUES (?, ?, ?, ?, ?, ?, ?, 'pocket', ?)",
			...[ticket, person, id, item.title, item.note, item.icon, price, Date.now()],
		);
		this.note('ticket bought', this.ticket(ticket, 'pocket'), person, 0 - price);
	}

	/** Asks a leader for what a ticket is for. A leader's own ticket needs nobody else. */
	use(id: string, { id: by, role }: PersonRow): void {
		const ticket = this.ticket(id, 'pocket');
		if (ticket.person !== by) throw new Refusal({ is: 'changed' });
		this.sql.exec("UPDATE tickets SET state = 'asked', declined = 0, asked = ? WHERE id = ?", Date.now(), id);
		this.note('ticket used', ticket, by);
		if (role === 'leader') this.give(id, by);
	}

	give(id: string, by: string): void {
		const ticket = this.ticket(id, 'asked');
		this.sql.exec("UPDATE tickets SET state = 'given' WHERE id = ?", id);
		this.note('ticket given', ticket, by);
	}

	/** Says "not today", and returns the ticket to the person's pocket. */
	decline(id: string, by: string): void {
		const ticket = this.ticket(id, 'asked');
		this.sql.exec("UPDATE tickets SET state = 'pocket', declined = 1 WHERE id = ?", id);
		this.note('ticket declined', ticket, by);
	}

	/** Returns the coins to the person, and the item to the shelf. */
	refund(id: string, by: string): void {
		const ticket = this.ticket(id, 'pocket', 'asked');
		this.sql.exec("UPDATE tickets SET state = 'refunded' WHERE id = ?", id);
		this.sql.exec('UPDATE items SET stock = stock + 1 WHERE id = ?', ticket.item);
		this.coins.add(ticket.person, ticket.paid, 'refund', id);
		this.note('ticket refunded', ticket, by, ticket.paid);
	}

	private boughtThisWeek(item: string, person: string): number {
		return this.sql
			.exec<{ count: number }>(
				"SELECT COUNT(*) AS count FROM tickets WHERE person = ? AND item = ? AND bought >= ? AND state != 'refunded'",
				...[person, item, weekStart(Date.now(), this.zone())],
			)
			.one().count;
	}

	private item(id: string): ItemRow {
		const item = this.sql.exec<ItemRow>('SELECT * FROM items WHERE id = ?', id).toArray()[0];
		if (!item) throw new Refusal({ is: 'changed' });
		return item;
	}

	private ticket(id: string, ...states: TicketRow['state'][]): TicketRow {
		const ticket = this.sql.exec<TicketRow>('SELECT * FROM tickets WHERE id = ?', id).toArray()[0];
		if (!ticket || !states.includes(ticket.state)) throw new Refusal({ is: 'changed' });
		return ticket;
	}

	private note(what: Happening, { id, person, item, title, note, icon, paid }: TicketRow, by: string, amount?: number): void {
		this.history.add({ what, by, person, about: id, ...(amount === undefined ? {} : { amount }), details: { item, title, note, icon, paid } });
	}
}
