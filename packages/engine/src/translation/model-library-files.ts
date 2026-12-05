import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ModelLibrary } from './model-libraries';

function sha256(bytes: Uint8Array): string {
	return createHash('sha256').update(bytes).digest('hex');
}

/**
 * For build tools: the path of `library` in `cacheDir`, downloaded on first use and checked
 * against its pinned size and SHA-256 every time.
 */
export async function verifiedLibraryFile(
	library: ModelLibrary,
	cacheDir: string
): Promise<string> {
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
