import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { createServer } from 'vite';
import { buildInstaller } from './workers.ts';

const PAGE = 'http://localhost:8788';

const installer = new Miniflare(
	convertV4MiniflareOptions({ port: 8787, modules: true, script: await buildInstaller(), compatibilityDate: '2026-08-01', bindings: { PAGE_ORIGIN: PAGE } }),
);
await installer.ready;
const page = await createServer({ server: { port: 8788, strictPort: true, host: 'localhost' } });
await page.listen();
console.log(`Open ${PAGE}. Setting up a group there installs a real Worker in the Cloudflare account that approves it.`);
