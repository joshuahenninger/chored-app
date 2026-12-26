// Puts the installer in Chored's own Cloudflare account. Groups get the group Worker that is inside it.
// GitHub Actions runs it before it publishes the page, with the token in CLOUDFLARE_API_TOKEN.
// To run it by hand: node tools/publishInstaller.ts <file holding an API token>
import { readFile } from 'node:fs/promises';
import { buildInstaller } from './workers.ts';

const API = 'https://api.cloudflare.com/client/v4';
const NAME = 'chored-installer';
const PAGE_ORIGIN = 'https://chored.app';

const [tokenFile] = process.argv.slice(2);
const token = (tokenFile ? await readFile(tokenFile, 'utf8') : process.env.CLOUDFLARE_API_TOKEN)?.trim();
if (!token) throw new Error('Name the file that holds the API token, or set CLOUDFLARE_API_TOKEN.');

async function call<Result>(method: string, path: string, body?: FormData | object): Promise<Result> {
	const isForm = body instanceof FormData;
	const response = await fetch(`${API}${path}`, {
		method,
		headers: { authorization: `Bearer ${token}`, ...(body && !isForm ? { 'content-type': 'application/json' } : {}) },
		...(body ? { body: isForm ? body : JSON.stringify(body) } : {}),
	});
	const answer = (await response.json()) as { success: boolean; result: Result; errors: unknown };
	if (!answer.success) throw new Error(`${method} ${path}: ${JSON.stringify(answer.errors)}`);
	return answer.result;
}

const accounts = await call<{ id: string }[]>('GET', '/accounts');
if (accounts.length !== 1) throw new Error(`The token should reach one account, and it reaches ${accounts.length}.`);
const workers = `/accounts/${accounts[0]?.id}/workers`;

const form = new FormData();
const metadata = {
	main_module: 'worker.js',
	compatibility_date: '2026-08-01',
	bindings: [{ type: 'plain_text', name: 'PAGE_ORIGIN', text: PAGE_ORIGIN }],
	// Leaders' permissions pass through it, so nothing about a request may be kept.
	observability: { enabled: false },
	logpush: false,
};
form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
form.append('worker.js', new Blob([await buildInstaller()], { type: 'application/javascript+module' }), 'worker.js');
await call('PUT', `${workers}/scripts/${NAME}`, form);
await call('POST', `${workers}/scripts/${NAME}/subdomain`, { enabled: true, previews_enabled: false });

const { subdomain } = await call<{ subdomain: string }>('GET', `${workers}/subdomain`);
console.log(`The installer is at https://${NAME}.${subdomain}.workers.dev`);
