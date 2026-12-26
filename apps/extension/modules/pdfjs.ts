import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { defineWxtModule } from 'wxt/modules';
import {
	PDF_CMAP_DIR,
	PDF_WASM_DIR,
	PDF_WASM_FILES,
	PDF_WASM_LICENSES,
	PDF_WORKER
} from '../src/lib/volume/pdf-files';

/**
 * Copies PDF.js's worker, image decoders and character maps, with their license notices, into the
 * extension, so they load from the extension's origin in development too. A `?url` import resolves to WXT's dev server there, and a worker
 * cannot start from another origin.
 */
export default defineWxtModule({
	name: 'yomi:pdfjs',
	setup(wxt) {
		const require = createRequire(join(wxt.config.root, 'package.json'));
		wxt.hook('build:publicAssets', (_wxt, files) => {
			files.push({
				absoluteSrc: require.resolve('pdfjs-dist/build/pdf.worker.min.mjs'),
				relativeDest: PDF_WORKER
			});
			for (const file of [...PDF_WASM_FILES, ...PDF_WASM_LICENSES]) {
				files.push({
					absoluteSrc: require.resolve(`pdfjs-dist/wasm/${file}`),
					relativeDest: `${PDF_WASM_DIR}/${file}`
				});
			}
			const cmaps = dirname(require.resolve('pdfjs-dist/cmaps/LICENSE'));
			for (const file of readdirSync(cmaps)) {
				files.push({ absoluteSrc: join(cmaps, file), relativeDest: `${PDF_CMAP_DIR}/${file}` });
			}
		});
	}
});
