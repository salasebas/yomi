import { join } from 'node:path';
import { MODEL_LIBRARIES, MODEL_LIBRARY_DIR } from '@yomi/engine/model-libraries';
import { verifiedLibraryFile } from '@yomi/engine/model-library-files';
import { defineWxtModule } from 'wxt/modules';

/** Bundles each pinned WebLLM model library, so the extension never loads code from the network. */
export default defineWxtModule({
	name: 'yomi:model-libraries',
	setup(wxt) {
		const cacheDir = join(wxt.config.root, 'node_modules', '.cache', 'model-libraries');
		wxt.hook('build:publicAssets', async (_wxt, files) => {
			for (const library of MODEL_LIBRARIES) {
				files.push({
					absoluteSrc: await verifiedLibraryFile(library, cacheDir),
					relativeDest: `${MODEL_LIBRARY_DIR}/${library.file}`
				});
			}
		});
	}
});
