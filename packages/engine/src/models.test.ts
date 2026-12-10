import { beforeEach, expect, test } from 'bun:test';
import { deleteUnlistedModelFiles, DETECTOR, INPAINTER, mangaOcr, TEXT_SEGMENTER } from './models';
import { LOCAL_MODELS } from './translation/local-llm';
import {
	MODEL_LIBRARIES,
	modelLibraryPath,
	type ModelLibrary
} from './translation/model-libraries';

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

test('the cleanup deletes the model files and libraries no model lists and keeps every listed one', async () => {
	const listed = [DETECTOR, mangaOcr('webgpu'), mangaOcr('wasm'), TEXT_SEGMENTER, INPAINTER]
		.flatMap((model) => model.files)
		.map((file) => file.url);
	const replacedDecoder =
		'https://huggingface.co/onnx-community/manga-ocr-base-ONNX/resolve/f9023406bb2f6b17df67bc4a327c56ecd20611f0/onnx/decoder_model_quantized.onnx';
	for (const url of [...listed, replacedDecoder]) cached('yomi-models').add(url);
	const webllmFiles = LOCAL_MODELS.flatMap((model) => model.files);
	for (const file of webllmFiles) cached(file.cache).add(file.url);
	const olderQwen =
		'https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC/resolve/0123456789abcdef0123456789abcdef01234567';
	cached('webllm/config').add(`${olderQwen}/mlc-chat-config.json`);
	cached('webllm/model').add(`${olderQwen}/params_shard_0.bin`);
	const modelLibraryUrl = (library: ModelLibrary) =>
		`https://yomi.example/${modelLibraryPath(library)}`;
	const libraries = MODEL_LIBRARIES.map(modelLibraryUrl);
	for (const url of libraries) cached('webllm/wasm').add(url);
	cached('webllm/wasm').add('https://yomi.example/webllm/Qwen3-4B-q4f16_1_cs1k-webgpu.wasm');

	await deleteUnlistedModelFiles(modelLibraryUrl);

	expect(cached('yomi-models')).toEqual(new Set(listed));
	for (const name of ['webllm/config', 'webllm/model']) {
		const current = webllmFiles.filter((file) => file.cache === name).map((file) => file.url);
		expect(cached(name)).toEqual(new Set(current));
	}
	expect(cached('webllm/wasm')).toEqual(new Set(libraries));
});
