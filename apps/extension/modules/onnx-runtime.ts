import { createRequire } from 'node:module';
import { join } from 'node:path';
import { defineWxtModule } from 'wxt/modules';
import { ONNX_RUNTIME_MJS } from '../src/lib/onnx-runtime-files';

/**
 * Copies ONNX Runtime's WASM loader into the extension, so it loads from the extension's origin in
 * development too. A `?url` import resolves to WXT's dev server there, and ONNX Runtime imports a
 * loader from another origin through a `blob:` URL, which the extension's CSP blocks.
 */
export default defineWxtModule({
	name: 'yomi:onnx-runtime',
	setup(wxt) {
		const require = createRequire(join(wxt.config.root, 'package.json'));
		wxt.hook('build:publicAssets', (_wxt, files) => {
			files.push({
				absoluteSrc: require.resolve('onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs'),
				relativeDest: ONNX_RUNTIME_MJS
			});
		});
	}
});
