import { DurableObject } from 'cloudflare:workers';
import type { GroupInfo } from '../shared/api.ts';
import { sha256 } from '../shared/hash.ts';

interface Env {
	GROUP: DurableObjectNamespace<Group>;
	LEADER_KEY_HASH: string;
}

// Any page may call, because the key in the request is what grants access. There are no cookies to misuse.
const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, OPTIONS',
	'access-control-max-age': '86400',
};

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { ...CORS, 'cache-control': 'no-store' } });

export default {
	async fetch(request, env) {
		if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

		const key = request.headers.get('authorization')?.replace(/^Bearer /, '');
		if (!key || (await sha256(key)) !== env.LEADER_KEY_HASH) return reply({ problem: 'key' }, 403);

		const group = env.GROUP.get(env.GROUP.idFromName('group'));
		switch (`${request.method} ${new URL(request.url).pathname}`) {
			case 'GET /group':
				return reply(await group.info());
			default:
				return reply({ problem: 'route' }, 404);
		}
	},
} satisfies ExportedHandler<Env>;

export class Group extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS facts (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
		ctx.storage.sql.exec("INSERT OR IGNORE INTO facts VALUES ('created', ?)", new Date().toISOString());
	}

	info(): GroupInfo {
		const { value } = this.ctx.storage.sql.exec<{ value: string }>("SELECT value FROM facts WHERE name = 'created'").one();
		return { created: value };
	}
}
