import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
	MODEL_LIBRARIES,
	MODEL_LIBRARY_DIR,
	type ModelLibrary
} from '@yomi/engine/model-libraries';
import { defineWxtModule } from 'wxt/modules';

function sha256(bytes: Uint8Array): string {
	return createHash('sha256').update(bytes).digest('hex');
}

async function verifiedCopy(library: ModelLibrary, cacheDir: string): Promise<string> {
	const path = join(cacheDir, library.file);
	const cached = await readFile(path).catch(() => undefined);
	if (cached && sha256(cached) === library.sha256) return path;

	const response = await fetch(library.url);
	if (!response.ok) throw new Error(`Downloading ${library.url} failed with ${response.status}`);
	const bytes = new Uint8Array(await response.arrayBuffer());
	const digest = sha256(bytes);
	if (bytes.byteLength !== library.size || digest !== library.sha256) {
		throw new Error(
			`${library.file} does not match its pin: got ${bytes.byteLength} bytes with SHA-256 ${digest}`
		);
	}
	await mkdir(cacheDir, { recursive: true });
	await writeFile(`${path}.partial`, bytes);
	await rename(`${path}.partial`, path);
	return path;
}

/** Bundles each pinned WebLLM model library, so the extension never loads code from the network. */
export default defineWxtModule({
	name: 'yomi:model-libraries',
	setup(wxt) {
		const cacheDir = join(wxt.config.root, 'node_modules', '.cache', 'model-libraries');
		wxt.hook('build:publicAssets', async (_wxt, files) => {
			for (const library of MODEL_LIBRARIES) {
				files.push({
					absoluteSrc: await verifiedCopy(library, cacheDir),
					relativeDest: `${MODEL_LIBRARY_DIR}/${library.file}`
				});
			}
		});
	}
});
