import { createReadStream } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { MODEL_LIBRARIES, MODEL_LIBRARY_DIR } from '@yomi/engine/model-libraries';
import { verifiedLibraryFile } from '@yomi/engine/model-library-files';
import type { AstroIntegration } from 'astro';

const CACHE_DIR = fileURLToPath(
	new URL('../node_modules/.cache/model-libraries/', import.meta.url)
);

/**
 * Serves each pinned WebLLM model library at `/webllm/<file>`, in dev and in the build, so the
 * playground runs the local model without loading code from another site.
 */
export function modelLibraries(): AstroIntegration {
	return {
		name: 'yomi:model-libraries',
		hooks: {
			'astro:server:setup': ({ server }) => {
				server.middlewares.use((request, response, next) => {
					const library = MODEL_LIBRARIES.find(
						(candidate) => request.url === `/${MODEL_LIBRARY_DIR}/${candidate.file}`
					);
					if (!library) {
						next();
						return;
					}
					verifiedLibraryFile(library, CACHE_DIR).then((path) => {
						response.setHeader('content-type', 'application/wasm');
						createReadStream(path).pipe(response);
					}, next);
				});
			},
			'astro:build:done': async ({ dir }) => {
				const target = new URL(`${MODEL_LIBRARY_DIR}/`, dir);
				await mkdir(target, { recursive: true });
				for (const library of MODEL_LIBRARIES) {
					const source = await verifiedLibraryFile(library, CACHE_DIR);
					await copyFile(source, fileURLToPath(new URL(library.file, target)));
				}
			}
		}
	};
}
