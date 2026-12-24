import { mkdir, writeFile } from 'node:fs/promises';
import { build } from 'rolldown';

async function bundle(input: string, define: Record<string, string> = {}): Promise<string> {
	const { output } = await build({ input, external: ['cloudflare:workers'], write: false, transform: { define }, output: { format: 'esm' } });
	return output[0].code;
}

/** Builds the installer, with the group's Worker inside it. */
export async function buildInstaller(): Promise<string> {
	return bundle('installer/worker.ts', { GROUP_WORKER: JSON.stringify(await bundle('group/worker.ts')) });
}

if (import.meta.main) {
	await mkdir('dist/installer', { recursive: true });
	await writeFile('dist/installer/worker.js', await buildInstaller());
}
