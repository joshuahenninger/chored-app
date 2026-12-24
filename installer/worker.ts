import type { InstallRequest } from '../shared/api.ts';
import { install } from './install.ts';

/** The group Worker's code. The build puts it here. */
declare const GROUP_WORKER: string;

interface Env {
	PAGE_ORIGIN: string;
}

// Cloudflare's API refuses calls from web pages, so this passes the install on. It never stores or logs the token.
export default {
	async fetch(request, env) {
		if (request.headers.get('origin') !== env.PAGE_ORIGIN) return new Response(null, { status: 403 });
		const headers = {
			'access-control-allow-origin': env.PAGE_ORIGIN,
			'access-control-allow-headers': 'authorization, content-type',
			'access-control-allow-methods': 'POST',
			'cache-control': 'no-store',
		};
		if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
		if (request.method !== 'POST' || new URL(request.url).pathname !== '/install') return new Response(null, { status: 404, headers });

		const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
		const body: Partial<InstallRequest> | null = await request.json<Partial<InstallRequest>>().catch(() => null);
		const hash = body?.leaderKeyHash;
		if (!token || typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) return new Response(null, { status: 400, headers });

		const answer = await install(token, hash, GROUP_WORKER);
		return Response.json(answer, { status: 'problem' in answer ? 502 : 200, headers });
	},
} satisfies ExportedHandler<Env>;
