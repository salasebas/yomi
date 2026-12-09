import { beforeEach, expect, test } from 'bun:test';
import { deleteUnlistedOnnxFiles, DETECTOR, INPAINTER, mangaOcr, TEXT_SEGMENTER } from './models';
import { LOCAL_MODELS } from './translation/local-llm';

const stored = new Map<string, Set<string>>();

function cached(name: string): Set<string> {
	const urls = stored.get(name) ?? new Set();
	stored.set(name, urls);
	return urls;
}

beforeEach(() => {
	stored.clear();
	// Bun has no Cache API; the cleanup only needs open, keys and delete.
	Object.defineProperty(globalThis, 'caches', {
		configurable: true,
		value: {
			open: async (name: string) => ({
				keys: async () => Array.from(cached(name), (url) => new Request(url)),
				delete: async (request: Request) => cached(name).delete(request.url)
			})
		}
	});
});

test('the cleanup deletes the ONNX files no model lists and keeps every listed and WebLLM file', async () => {
	const listed = [DETECTOR, mangaOcr('webgpu'), mangaOcr('wasm'), TEXT_SEGMENTER, INPAINTER]
		.flatMap((model) => model.files)
		.map((file) => file.url);
	const replacedDecoder =
		'https://huggingface.co/onnx-community/manga-ocr-base-ONNX/resolve/f9023406bb2f6b17df67bc4a327c56ecd20611f0/onnx/decoder_model_quantized.onnx';
	for (const url of [...listed, replacedDecoder]) cached('yomi-models').add(url);
	const webllmFiles = LOCAL_MODELS.flatMap((model) => model.files);
	for (const file of webllmFiles) cached(file.cache).add(file.url);

	await deleteUnlistedOnnxFiles();

	expect(cached('yomi-models')).toEqual(new Set(listed));
	for (const file of webllmFiles) expect(cached(file.cache)).toContain(file.url);
});
