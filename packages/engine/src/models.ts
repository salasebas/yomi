import type { ExecutionProvider } from './gpu';
import type { ModelDefinition, PinnedFile } from './storage/model-store';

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

/** The int8 decoder; it runs on WASM on every device. */
const MANGA_OCR_DECODER_INT8 = huggingFace(
	MANGA_OCR_REPO,
	MANGA_OCR_COMMIT,
	'onnx/decoder_model_quantized.onnx',
	'2e7177d2b0a59f1c612b694ed70c13971bee765cc2b2bc7bc9376e4753652f27',
	29_627_936
);

const MANGA_OCR_VOCABULARY = huggingFace(
	'kha-white/manga-ocr-base',
	'aa6573bd10b0d446cbf622e29c3e084914df9741',
	'vocab.txt',
	'344fbb6b8bf18c57839e924e2c9365434697e0227fac00b88bb4899b78aa594d',
	24_072
);

/** manga-ocr's files for a device: encoder, decoder and vocabulary, in that order. */
export function mangaOcr(provider: ExecutionProvider): ModelDefinition {
	return {
		id: provider === 'webgpu' ? 'manga-ocr-webgpu' : 'manga-ocr',
		name: 'Japanese text reader (manga-ocr)',
		license: 'Apache-2.0',
		source: `https://huggingface.co/${MANGA_OCR_REPO}`,
		files: [
			provider === 'webgpu' ? MANGA_OCR_ENCODER_Q4F16 : MANGA_OCR_ENCODER_INT8,
			MANGA_OCR_DECODER_INT8,
			MANGA_OCR_VOCABULARY
		]
	};
}

export const INPAINTER = {
	id: 'migan',
	name: 'Text remover over artwork (MI-GAN)',
	license: 'MIT',
	source: 'https://huggingface.co/andraniksargsyan/migan',
	files: [
		huggingFace(
			'andraniksargsyan/migan',
			'406830d0fa60666da0071c342ad2fbc8f30c5c64',
			'migan_pipeline_v2.onnx',
			'6f1f3530a1a2324b19752018ce756088b07973cda8d7d890034ace5c8a48c40b',
			28_079_181
		)
	]
} as const satisfies ModelDefinition;

/** Models every Japanese translation needs on a device, whatever the translator. */
export function pipelineModels(provider: ExecutionProvider): ModelDefinition[] {
	return [DETECTOR, mangaOcr(provider), INPAINTER];
}
