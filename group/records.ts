import type { Device, Person, Role } from '../shared/api.ts';
import { Refusal } from './refusal.ts';
import { addColumns } from './tables.ts';

export type PersonRow = {
	id: string;
	name: string;
	face: string;
	role: Role;
	/** Hashed. */
	pin: string | null;
	pin_misses: number;
	pin_wait: number;
	/** When a leader removed them. Their coins stay on record. */
	removed: number | null;
};

export type DeviceRow = {
	id: string;
	/** Nobody, for a shared device. */
	person: string | null;
	/** Whether that person signed out, which leaves the device to everyone until they are back. */
	signed_out: number;
	/** Who tapped their face on a device that everyone can use, and until when it stays theirs. */
	acting: string | null;
	acting_until: number;
	about: string;
	added: number;
	seen: number;
	/** The address for its notifications. Nothing, while they are off, and empty when it stopped working. */
	push: string | null;
};

const TABLES = `
	CREATE TABLE IF NOT EXISTS facts (name TEXT PRIMARY KEY, value TEXT NOT NULL);
	CREATE TABLE IF NOT EXISTS people (
		id TEXT PRIMARY KEY, name TEXT NOT NULL, face TEXT NOT NULL, role TEXT NOT NULL, added INTEGER NOT NULL,
		pin TEXT, pin_misses INTEGER NOT NULL DEFAULT 0, pin_wait INTEGER NOT NULL DEFAULT 0
	);
	CREATE TABLE IF NOT EXISTS devices (
		id TEXT PRIMARY KEY, secret TEXT NOT NULL UNIQUE, person TEXT, acting TEXT, acting_until INTEGER NOT NULL DEFAULT 0,
		about TEXT NOT NULL, added INTEGER NOT NULL, seen INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS invites (secret TEXT PRIMARY KEY, person TEXT, expires INTEGER NOT NULL);
`;

/** What a face from before emoji turns into. Such a face was four digits, and the first one was already its color. */
const FIRST_EMOJI = ['🦊', '🐼', '🦁', '🐸', '🐙', '🦄', '🐯', '🐨', '🦉', '🐶'];

const HOUR = 3_600_000;

/** The group's tables. Secrets and PINs come in already hashed. */
export class Records {
	private readonly sql: SqlStorage;

	constructor(sql: SqlStorage) {
		this.sql = sql;
		sql.exec(TABLES);
		addColumns(sql, 'people', { removed: 'INTEGER' });
		addColumns(sql, 'devices', { push: 'TEXT', signed_out: 'INTEGER NOT NULL DEFAULT 0' });
		for (const { id, face } of sql.exec<PersonRow>("SELECT * FROM people WHERE face GLOB '[0-9][0-9][0-9][0-9]'").toArray()) {
			sql.exec('UPDATE people SET face = ? WHERE id = ?', `${face[0]}${FIRST_EMOJI[Number(face[1])]}`, id);
		}
		sql.exec("INSERT OR IGNORE INTO facts VALUES ('created', ?)", new Date().toISOString());
	}

	private first<Row extends Record<string, SqlStorageValue>>(query: string, ...values: SqlStorageValue[]): Row | undefined {
		return this.sql.exec<Row>(query, ...values).toArray()[0];
	}

	fact(name: string): string | undefined {
		return this.first<{ value: string }>('SELECT value FROM facts WHERE name = ?', name)?.value;
	}

	setFact(name: string, value: string): void {
		this.sql.exec('INSERT OR REPLACE INTO facts VALUES (?, ?)', name, value);
	}

	/** Does something the first time only, such as filling a new table from an old one. */
	once(name: string, run: () => void): void {
		if (this.fact(name)) return;
		run();
		this.setFact(name, 'done');
	}

	people(): Person[] {
		return this.sql.exec<PersonRow>('SELECT * FROM people WHERE removed IS NULL ORDER BY added, rowid').toArray().map(showPerson);
	}

	person(id: string): PersonRow {
		const person = this.first<PersonRow>('SELECT * FROM people WHERE id = ? AND removed IS NULL', id);
		if (!person) throw new Refusal({ is: 'input' });
		return person;
	}

	leaderCount(): number {
		return this.people().filter(({ role }) => role === 'leader').length;
	}

	addPerson(name: string, face: string, role: Role): string {
		const id = crypto.randomUUID();
		this.sql.exec('INSERT INTO people (id, name, face, role, added) VALUES (?, ?, ?, ?, ?)', id, name, face, role, Date.now());
		return id;
	}

	editPerson(id: string, name: string, face: string, role: Role): void {
		this.sql.exec('UPDATE people SET name = ?, face = ?, role = ? WHERE id = ?', name, face, role, id);
	}

	/** Takes a person out of the group, along with their devices and invites. */
	removePerson(id: string): void {
		this.endActing(id);
		this.sql.exec('DELETE FROM devices WHERE person = ?', id);
		this.sql.exec('DELETE FROM invites WHERE person = ?', id);
		this.sql.exec('UPDATE people SET removed = ?, pin = NULL WHERE id = ?', Date.now(), id);
	}

	setPin(id: string, pin: string | null): void {
		this.sql.exec('UPDATE people SET pin = ?, pin_misses = 0, pin_wait = 0 WHERE id = ?', pin, id);
	}

	setPinMisses(id: string, misses: number, wait: number): void {
		this.sql.exec('UPDATE people SET pin_misses = ?, pin_wait = ? WHERE id = ?', misses, wait, id);
	}

	deviceBySecret(secret: string): DeviceRow | undefined {
		return this.first<DeviceRow>('SELECT * FROM devices WHERE secret = ?', secret);
	}

	device(id: string): DeviceRow | undefined {
		return this.first<DeviceRow>('SELECT * FROM devices WHERE id = ?', id);
	}

	devices(thisDevice: string): Device[] {
		const rows = this.sql.exec<DeviceRow>('SELECT * FROM devices ORDER BY added, rowid').toArray();
		return rows.map(({ id, person, about, added, seen }) => ({
			id,
			person,
			about,
			added: new Date(added).toISOString(),
			seen: new Date(seen).toISOString(),
			isThis: id === thisDevice,
		}));
	}

	addDevice(secret: string, person: string | null, about: string): string {
		const id = crypto.randomUUID();
		const now = Date.now();
		this.sql.exec('INSERT INTO devices (id, secret, person, about, added, seen) VALUES (?, ?, ?, ?, ?, ?)', id, secret, person, about, now, now);
		return id;
	}

	removeDevice(id: string): void {
		this.sql.exec('DELETE FROM devices WHERE id = ?', id);
	}

	devicesWithPush(): DeviceRow[] {
		return this.sql.exec<DeviceRow>("SELECT * FROM devices WHERE push != ''").toArray();
	}

	setPush(id: string, push: string | null): void {
		this.sql.exec('UPDATE devices SET push = ? WHERE id = ?', push, id);
	}

	/** Marks that an address stopped working, unless the device already has a newer one. */
	losePush(id: string, push: string): void {
		this.sql.exec("UPDATE devices SET push = '' WHERE id = ? AND push = ?", id, push);
	}

	/** Saves when a device was last used, to the hour, so that most requests write nothing. */
	markSeen({ id, seen }: DeviceRow, now: number): void {
		if (now - seen > HOUR) this.sql.exec('UPDATE devices SET seen = ? WHERE id = ?', now, id);
	}

	setActing(device: string, person: string | null, until: number): void {
		this.sql.exec('UPDATE devices SET acting = ?, acting_until = ? WHERE id = ?', person, until, device);
	}

	/** Signs the person that a device belongs to in or out. Either way, nobody else is on it anymore. */
	setSignedOut(device: string, isSignedOut: boolean): void {
		this.sql.exec('UPDATE devices SET signed_out = ?, acting = NULL WHERE id = ?', isSignedOut ? 1 : 0, device);
	}

	/** Takes a person off every shared device, so that they have to tap their face again. */
	endActing(person: string): void {
		this.sql.exec('UPDATE devices SET acting = NULL WHERE acting = ?', person);
	}

	invite(secret: string, now: number): { person: string | null } | undefined {
		return this.first<{ person: string | null }>('SELECT person FROM invites WHERE secret = ? AND expires > ?', secret, now);
	}

	addInvite(secret: string, person: string | null, expires: number): void {
		this.sql.exec('DELETE FROM invites WHERE expires <= ?', Date.now());
		this.sql.exec('INSERT INTO invites VALUES (?, ?, ?)', secret, person, expires);
	}

	/** Uses up an invite, and returns whether it was still there to use. */
	takeInvite(secret: string): boolean {
		return this.first('DELETE FROM invites WHERE secret = ? RETURNING secret', secret) !== undefined;
	}
}

export function showPerson({ id, name, face, role, pin }: PersonRow): Person {
	return { id, name, face, role, hasPin: pin !== null };
}
