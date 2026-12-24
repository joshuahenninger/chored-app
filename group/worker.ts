import { CORS, type Env } from './group.ts';

export { Group } from './group.ts';

export default {
	async fetch(request, env) {
		if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
		return env.GROUP.get(env.GROUP.idFromName('group')).fetch(request);
	},
} satisfies ExportedHandler<Env>;
