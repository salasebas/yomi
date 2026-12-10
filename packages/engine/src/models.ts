import type { ExecutionProvider } from './gpu';
import { deleteUnlistedFiles, type ModelDefinition, type PinnedFile } from './storage/model-store';
import { LOCAL_MODELS } from './translation/local-llm';
import {
	MODEL_LIBRARIES,
	MODEL_LIBRARY_CACHE,
	type ModelLibrary
} from './translation/model-libraries';

const ONNX_CACHE = 'yomi-models';

function huggingFace(
	repo: string,
	commit: string,
	path: string,
	sha256: string,
	size: number
): PinnedFile {
	return {
		url: `https://huggingface.co/${repo}/resolve/${commit}/${path}`,
		sha256,
		size,
		cache: ONNX_CACHE
	};
}

export const DETECTOR = {
	id: 'detector',
	name: 'Text and bubble detector',
	license: 'Apache-2.0',
	source: 'https://huggingface.co/ogkalu/comic-text-and-bubble-detector',
	files: [
		huggingFace(
			'ogkalu/comic-text-and-bubble-detector',
			'16e8a622f91fabc6b5b65c96d32d1183f8843546',
			'detector-v4-s_int8.onnx',
			'5fe9e4f576e49d4e7e8b0e029d6d3cdc252abd4694113e1cae120e62c931ea79',
			11_120_765
		)
	]
} as const satisfies ModelDefinition;

const MANGA_OCR_REPO = 'onnx-community/manga-ocr-base-ONNX';
const MANGA_OCR_COMMIT = 'f9023406bb2f6b17df67bc4a327c56ecd20611f0';

/** The int8 encoder, for WASM. */
const MANGA_OCR_ENCODER_INT8 = huggingFace(
	MANGA_OCR_REPO,
	MANGA_OCR_COMMIT,
	'onnx/encoder_model_quantized.onnx',
	'ddd1af56963093795705fa38da6ce7e6567d1658e7c7359db7e13fcd37dbf279',
	86_967_767
);

/** The 4-bit encoder with fp16 activations, for WebGPU, where it runs 14 times faster than int8 on WASM. */
const MANGA_OCR_ENCODER_Q4F16 = huggingFace(
	MANGA_OCR_REPO,
	MANGA_OCR_COMMIT,
	'onnx/encoder_model_q4f16.onnx',
	'f491a4507ee9f4306b882abb13362a025439afef52a5f9c07d26623aea3bccd1',
	49_758_716
);

/** manga-ocr's decoder exported with cached attention state, by `packages/engine/scripts/export-manga-ocr-kv.py`. */
const MANGA_OCR_KV_REPO = 'salasebas/manga-ocr-kv-cache-onnx';
const MANGA_OCR_KV_COMMIT = '53b3013c4ff781a58508df1558398bbae7ed2e48';

/** Projects the encoder output into each decoder layer's cross-attention keys and values, once per batch. */
const MANGA_OCR_CROSS_KV_FP32 = huggingFace(
	MANGA_OCR_KV_REPO,
	MANGA_OCR_KV_COMMIT,
	'onnx/cross_kv.onnx',
	'26d390934ce96ad86b5a28dd54ae168b7ef3a278520f67acc311aca10054560f',
	9_459_735
);

const MANGA_OCR_CROSS_KV_INT8 = huggingFace(
	MANGA_OCR_KV_REPO,
	MANGA_OCR_KV_COMMIT,
	'onnx/cross_kv_int8.onnx',
	'a62312b4e653d33e141520e1e9dd8963c9125f21b34148615a9ce9ea818d81da',
	2_389_268
);

/** One int8 decoder step: the next token from the previous one and the cached keys and values. */
const MANGA_OCR_DECODER_STEP_INT8 = huggingFace(
	MANGA_OCR_KV_REPO,
	MANGA_OCR_KV_COMMIT,
	'onnx/decoder_step_int8.onnx',
	'c0a6c8c8b14f8a5b7550b049e026d53bc2401c53c4ff7b883d6ac4d799701333',
	27_161_998
);

const MANGA_OCR_VOCABULARY = huggingFace(
	'kha-white/manga-ocr-base',
	'aa6573bd10b0d446cbf622e29c3e084914df9741',
	'vocab.txt',
	'344fbb6b8bf18c57839e924e2c9365434697e0227fac00b88bb4899b78aa594d',
	24_072
);

/** manga-ocr's files for a device: encoder, cross-attention projection, decoder step and vocabulary, in that order. */
export function mangaOcr(provider: ExecutionProvider): ModelDefinition {
	return {
		id: provider === 'webgpu' ? 'manga-ocr-webgpu' : 'manga-ocr',
		name: 'Japanese text reader (manga-ocr)',
		license: 'Apache-2.0',
		source: 'https://huggingface.co/kha-white/manga-ocr-base',
		files: [
			provider === 'webgpu' ? MANGA_OCR_ENCODER_Q4F16 : MANGA_OCR_ENCODER_INT8,
			provider === 'webgpu' ? MANGA_OCR_CROSS_KV_FP32 : MANGA_OCR_CROSS_KV_INT8,
			MANGA_OCR_DECODER_STEP_INT8,
			MANGA_OCR_VOCABULARY
		]
	};
}

/** AOT-GAN trained on manga by zyddnys for manga-image-translator (GPL-3.0), traced to ONNX by ogkalu with dynamic height and width. The model card says MIT. */
export const INPAINTER = {
	id: 'aot',
	name: 'Text remover over artwork (AOT)',
	license: 'GPL-3.0',
	source: 'https://huggingface.co/ogkalu/aot-inpainting',
	files: [
		huggingFace(
			'ogkalu/aot-inpainting',
			'42ffc84ff1bd46dd95f1c5a41e83ee7e98f39189',
			'aot.onnx',
			'ffd39ed8e2a275869d3b49180d030f0d8b8b9c2c20ed0e099ecd207201f0eada',
			23_068_213
		)
	]
} as const satisfies ModelDefinition;

/** comic-text-detector's text mask head, exported by `packages/engine/scripts/export-text-segmenter.py`. */
export const TEXT_SEGMENTER = {
	id: 'text-segmenter',
	name: 'Text mask (comic-text-detector)',
	license: 'GPL-3.0',
	source: 'https://github.com/dmMaze/comic-text-detector',
	files: [
		huggingFace(
			'salasebas/comic-text-detector-seg-onnx',
			'dd5d1dab270ec7721a1a95c12d0f7bd7f746f7cd',
			'comic-text-detector-seg.onnx',
			'b9bbd5a6b23884c373173a0dab856e940339f3afa6f90ff3affa54fbb59a4b68',
			65_568_537
		)
	]
} as const satisfies ModelDefinition;

/** Models every page with text needs on a device, in the order it uses them. */
export function pageModels(provider: ExecutionProvider): ModelDefinition[] {
	return [DETECTOR, mangaOcr(provider), TEXT_SEGMENTER];
}

/** Models a Japanese translation can need on a device, whatever the translator, in the order it uses them. */
export function pipelineModels(provider: ExecutionProvider): ModelDefinition[] {
	return [...pageModels(provider), INPAINTER];
}

/** Every model this version can download, on any device. */
export const ALL_MODELS: readonly ModelDefinition[] = Array.from(
	new Set([...pipelineModels('webgpu'), ...pipelineModels('wasm'), ...LOCAL_MODELS])
);

/**
 * Deletes the cached model files that no model of this version lists, such as weights a newer
 * version replaced or re-pinned, and every model library WebLLM stored at a URL other than
 * `modelLibraryUrl` of a current library.
 */
export function deleteUnlistedModelFiles(
	modelLibraryUrl: (library: ModelLibrary) => string
): Promise<void> {
	return deleteUnlistedFiles([
		...ALL_MODELS.flatMap((model) => model.files),
		...MODEL_LIBRARIES.map((library) => ({
			url: modelLibraryUrl(library),
			cache: MODEL_LIBRARY_CACHE
		}))
	]);
}
