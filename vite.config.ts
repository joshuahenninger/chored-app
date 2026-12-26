import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode, command }) => {
	const { VITE_CLIENT_ID, VITE_INSTALLER } = loadEnv(mode, process.cwd());
	if (!process.env.VITEST && (!VITE_CLIENT_ID || !VITE_INSTALLER)) {
		throw new Error(`Set VITE_CLIENT_ID and VITE_INSTALLER for ${mode}. README.md says how.`);
	}

	// The policy goes in the page, so that the browser test runs with it. The dev server needs inline
	// scripts for live reload, so only the build gets it.
	const policy = [
		"default-src 'none'",
		"script-src 'self'",
		"style-src 'self'",
		"font-src 'self'",
		"manifest-src 'self'",
		"img-src 'self' https://*.workers.dev",
		`connect-src 'self' ${VITE_INSTALLER} https://dash.cloudflare.com https://cloudflare-dns.com https://*.workers.dev wss://*.workers.dev`,
		"base-uri 'none'",
		"form-action 'none'",
	].join('; ');

	return {
		// The policy doesn't allow a font inside the stylesheet, where Vite puts small files.
		build: { assetsInlineLimit: 0 },
		plugins: [
			react(),
			command === 'build' && {
				name: 'content-security-policy',
				transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' as const }],
			},
		],
		test: { include: ['test/**/*.test.ts'] },
	};
});
