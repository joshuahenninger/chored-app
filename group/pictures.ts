import { newSecret } from '../shared/secrets.ts';
import { Refusal } from './refusal.ts';

const TABLES = 'CREATE TABLE IF NOT EXISTS pictures (id TEXT PRIMARY KEY, bytes BLOB NOT NULL, added INTEGER NOT NULL);';

const DAY = 86_400_000;
const MOST_BYTES = 100_000;
const YEAR_IN_SECONDS = 31_536_000;

/** Everywhere that a photo can be in use. */
const USES = [
	'SELECT SUBSTR(face, 2) FROM people WHERE removed IS NULL',
	...['tasks', 'templates', 'items', 'tickets', 'goals'].map((table) => `SELECT icon FROM ${table} WHERE icon IS NOT NULL`),
	"SELECT COALESCE(JSON_EXTRACT(value, '$.currency.icon'), '') FROM facts WHERE name = 'extras'",
];

/** Whether some text names a photo in the group. */
export const isPhoto = (picture: string) => /^pic:[\w-]{20,64}$/.test(picture);

/**
 * Photos that leaders added. An image on a page can't send a key, so each photo's address is a secret
 * of its own, and only the group's views have it.
 */
export class Pictures {
	private readonly sql: SqlStorage;

	constructor(sql: SqlStorage) {
		this.sql = sql;
		sql.exec(TABLES);
	}

	/** Saves a JPEG, and returns what names it. */
	add(bytes: Uint8Array): string {
		const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
		if (!isJpeg || bytes.length > MOST_BYTES) throw new Refusal({ is: 'input' });
		this.sweep();
		const id = newSecret();
		this.sql.exec('INSERT INTO pictures VALUES (?, ?, ?)', id, bytes, Date.now());
		return `pic:${id}`;
	}

	/** Deletes the photo of a face that nobody has anymore. */
	forgetFace(face: string): void {
		this.sql.exec("DELETE FROM pictures WHERE 'pic:' || id = ?", face.slice(1));
	}

	show(id: string): Response {
		const row = this.sql.exec<{ bytes: ArrayBuffer }>('SELECT bytes FROM pictures WHERE id = ?', id).toArray()[0];
		if (!row) return new Response(null, { status: 404 });
		return new Response(row.bytes, {
			headers: {
				'content-type': 'image/jpeg',
				'x-content-type-options': 'nosniff',
				'cross-origin-resource-policy': 'cross-origin',
				'cache-control': `private, max-age=${YEAR_IN_SECONDS}, immutable`,
			},
		});
	}

	/** Deletes photos that nothing uses, such as one that someone added and then changed their mind about. */
	private sweep(): void {
		const unused = USES.map((used) => `AND 'pic:' || id NOT IN (${used})`).join(' ');
		this.sql.exec(`DELETE FROM pictures WHERE added < ? ${unused}`, Date.now() - DAY);
	}
}
