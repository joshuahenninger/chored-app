import { convertV4MiniflareOptions, Miniflare, type Request, Response } from 'miniflare';
import { buildInstaller } from '../tools/workers.ts';
import { startPushService } from './pushService.ts';

export const PAGE = 'http://localhost:8791';
export const TOKEN = 'the-token';

const ok = (result: unknown) => Response.json({ success: true, errors: [], result });
export const refuse = (status: number, code: number, message: string) => Response.json({ success: false, errors: [{ code, message }] }, { status });

interface Account {
	accounts: { id: string }[];
	subdomain?: string;
	/** Routes that answer differently from a healthy account's. */
	refusals: Record<string, () => Response>;
	enabled: boolean;
	calls: string[];
}

interface Metadata {
	main_module: string;
	compatibility_date: string;
	migrations?: object;
	bindings: { type: string; name: string; text?: string }[];
}

/** Runs the real installer against a stand-in for Cloudflare, which runs what it uploads in Cloudflare's local runtime. */
export async function startFakeCloudflare() {
	const account: Account = { accounts: [{ id: 'acct' }], refusals: {}, enabled: false, calls: [] };
	const push = startPushService();
	let worker: Miniflare | undefined;
	let deploy: (ahead: number) => Promise<void> = async () => {};

	async function api(request: Request): Promise<Response> {
		const url = new URL(request.url);
		const route = `${request.method} ${url.pathname.replace('/client/v4', '')}`;
		account.calls.push(route);
		if (url.origin !== 'https://api.cloudflare.com' || request.headers.get('authorization') !== `Bearer ${TOKEN}`) return refuse(401, 10000, 'Authentication error');
		const refusal = account.refusals[route];
		if (refusal) return refusal();

		switch (route) {
			case 'GET /accounts':
				return ok(account.accounts);
			case 'GET /accounts/acct/workers/scripts':
				return ok(worker ? [{ id: 'chored-group' }] : []);
			case 'GET /accounts/acct/workers/subdomain':
				return account.subdomain ? ok({ subdomain: account.subdomain }) : refuse(404, 10007, 'No workers.dev subdomain');
			case 'PUT /accounts/acct/workers/subdomain':
				account.subdomain = ((await request.json()) as { subdomain: string }).subdomain;
				return ok({ subdomain: account.subdomain });
			case 'PUT /accounts/acct/workers/scripts/chored-group': {
				const form = await request.formData();
				const read = (name: string) => (form.get(name) as unknown as Blob).text();
				const metadata: Metadata = JSON.parse(await read('metadata'));
				if (Boolean(metadata.migrations) === Boolean(worker)) return refuse(412, 10079, 'Migration tag precondition failed');
				const code = await read(metadata.main_module);
				deploy = async (ahead) => {
					const options = convertV4MiniflareOptions({
						modules: true,
						// The runtime's own timers go by the real clock, so they have to be set back by as much.
						script: `const now = Date.now; Date.now = () => now() + ${ahead};\n${code.replaceAll('storage.setAlarm(', `storage.setAlarm(${-ahead} + `)}`,
						compatibilityDate: metadata.compatibility_date,
						outboundService: push.receive,
						durableObjects: { GROUP: { className: 'Group', useSQLite: true } },
						bindings: Object.fromEntries(metadata.bindings.flatMap(({ name, text }) => (text === undefined ? [] : [[name, text]]))),
					});
					if (worker) await worker.setOptions(options);
					else worker = new Miniflare(options);
					await worker.ready;
				};
				await deploy(0);
				return ok({ id: 'chored-group' });
			}
			case 'POST /accounts/acct/workers/scripts/chored-group/subdomain':
				account.enabled = true;
				return ok({ enabled: true });
			default:
				return refuse(404, 7003, `No route for ${route}`);
		}
	}

	const installer = new Miniflare(
		convertV4MiniflareOptions({
			modules: true,
			script: await buildInstaller(),
			compatibilityDate: '2026-08-01',
			bindings: { PAGE_ORIGIN: PAGE },
			outboundService: api,
		}),
	);
	await installer.ready;

	return {
		account,
		installer,
		push,
		/** Installs or updates the group, the way the page does. */
		install: (leaderKeyHash: string, origin = PAGE) =>
			installer.dispatchFetch('https://installer.test/install', {
				method: 'POST',
				headers: { origin, authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
				body: JSON.stringify({ leaderKeyHash }),
			}),
		/** Moves the group's clock to this many milliseconds after the real one. */
		skipAhead: (ahead: number) => deploy(ahead),
		/** Calls the group's Worker, as its public address would. */
		group(path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
			if (!worker || !account.enabled) throw new Error('The group has no address yet.');
			return worker.dispatchFetch(`https://group.test${path}`, init);
		},
		async stop() {
			await installer.dispose();
			await worker?.dispose();
		},
	};
}
