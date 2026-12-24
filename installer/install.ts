import type { InstallAnswer } from '../shared/api.ts';

const API = 'https://api.cloudflare.com/client/v4';
const NAME = 'chored-group';

class Refused extends Error {
	readonly status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

/**
 * Installs the group's Worker in the account that a Cloudflare access token opens.
 * Installing again replaces the code and the leader key, and keeps the data.
 */
export async function install(token: string, leaderKeyHash: string, groupWorker: string): Promise<InstallAnswer> {
	async function call<Result>(method: string, path: string, body?: FormData | object): Promise<Result> {
		const isForm = body instanceof FormData;
		const response = await fetch(`${API}${path}`, {
			method,
			headers: { authorization: `Bearer ${token}`, ...(body && !isForm ? { 'content-type': 'application/json' } : {}) },
			...(body ? { body: isForm ? body : JSON.stringify(body) } : {}),
		});
		const answer: { success?: boolean; result?: Result; errors?: { code: number; message: string }[] } = await response.json<object>().catch(() => ({}));
		if (!response.ok || !answer.success) {
			throw new Refused(response.status, answer.errors?.map(({ code, message }) => `${message} (${code})`).join(' ') || `HTTP ${response.status}`);
		}
		return answer.result as Result;
	}

	try {
		const accounts = await call<{ id: string }[]>('GET', '/accounts');
		const [account] = accounts;
		if (!account || accounts.length > 1) return { problem: { is: 'accounts', found: accounts.length } };
		const workers = `/accounts/${account.id}/workers`;

		const scripts = await call<{ id: string }[]>('GET', `${workers}/scripts`);
		const isInstalled = scripts.some(({ id }) => id === NAME);

		const { subdomain } = await call<{ subdomain: string }>('GET', `${workers}/subdomain`).catch((error: unknown) => {
			// Only a 404 means the account has no address yet. Replacing one would break its other Workers.
			if (!(error instanceof Refused) || error.status !== 404) throw error;
			return call<{ subdomain: string }>('PUT', `${workers}/subdomain`, { subdomain: `chored-${crypto.randomUUID().slice(0, 8)}` });
		});

		const form = new FormData();
		const metadata = {
			main_module: 'worker.js',
			compatibility_date: '2026-08-01',
			bindings: [
				{ type: 'durable_object_namespace', name: 'GROUP', class_name: 'Group' },
				{ type: 'plain_text', name: 'LEADER_KEY_HASH', text: leaderKeyHash },
			],
			...(isInstalled ? {} : { migrations: { new_tag: 'v1', steps: [{ new_sqlite_classes: ['Group'] }] } }),
		};
		form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
		form.append('worker.js', new Blob([groupWorker], { type: 'application/javascript+module' }), 'worker.js');
		await call('PUT', `${workers}/scripts/${NAME}`, form);
		await call('POST', `${workers}/scripts/${NAME}/subdomain`, { enabled: true });

		return { url: `https://${NAME}.${subdomain}.workers.dev` };
	} catch (error) {
		if (error instanceof Refused) return { problem: { is: 'refused', message: error.message } };
		throw error;
	}
}
