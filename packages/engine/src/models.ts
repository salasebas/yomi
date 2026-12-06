import type { ExecutionProvider } from './gpu';
import type { ModelDefinition, PinnedFile } from './storage/model-store';
import { LANGUAGE_NAMES, type SourceLanguage } from './translation/languages';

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

/** PP-OCRv5's text line detector, which splits text boxes into lines for the Korean and Chinese readers. */
export const PP_OCR_LINES = {
	id: 'pp-ocr-lines',
	name: 'Line finder for Korean and Chinese (PP-OCRv5)',
	license: 'Apache-2.0',
	source: 'https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx',
	files: [
		huggingFace(
			'PaddlePaddle/PP-OCRv5_mobile_det_onnx',
			'e6f4fa85f00e168c862bc462aebca69eef9b3d3d',
			'inference.onnx',
			'a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d',
			4_826_518
		)
	]
} as const satisfies ModelDefinition;

export type PpOcrLanguage = Exclude<SourceLanguage, 'ja'>;

/** A PP-OCRv5 recognizer and its `inference.yml`, which holds the dictionary it decodes with. */
function ppOcrRecognizer(input: {
	repo: string;
	commit: string;
	model: { sha256: string; size: number };
	config: { sha256: string; size: number };
}) {
	const { repo, commit, model, config } = input;
	return {
		repo,
		files: [
			huggingFace(repo, commit, 'inference.onnx', model.sha256, model.size),
			huggingFace(repo, commit, 'inference.yml', config.sha256, config.size)
		]
	};
}

const PP_OCR_RECOGNIZERS = {
	zh: ppOcrRecognizer({
		repo: 'PaddlePaddle/PP-OCRv5_mobile_rec_onnx',
		commit: 'ed152b8b495f84de93cda5709d768548a9127622',
		model: {
			sha256: 'da72dc72ca4dc220df0dfde68c1dedc31c58d3e76a25871122e5056227d50092',
			size: 16_534_782
		},
		config: {
			sha256: '5dfeb2777f6d0db8177d8128a8acfcf6e6276dc4ac73ea3bf0dc06d6a5e85d8e',
			size: 148_345
		}
	}),
	ko: ppOcrRecognizer({
		repo: 'PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx',
		commit: '5c6f574b8e2230adf4287b33e736d71b9fabd28e',
		model: {
			sha256: '92f0b7785e64fc9090106a241cf4c1eb97472824558272751b88a2a4476d3a08',
			size: 13_418_787
		},
		config: {
			sha256: 'f757fa1c40e99edcf27e9cce879b93eb2a51fa46f5ef39095689b8c37dd75998',
			size: 96_039
		}
	})
} satisfies Record<PpOcrLanguage, unknown>;

/** PP-OCRv5's recognizer for `language` and its configuration, in that order. */
export function ppOcr(language: PpOcrLanguage): ModelDefinition {
	const recognizer = PP_OCR_RECOGNIZERS[language];
	return {
		id: `pp-ocr-${language}`,
		name: `${LANGUAGE_NAMES[language]} text reader (PP-OCRv5)`,
		license: 'Apache-2.0',
		source: `https://huggingface.co/${recognizer.repo}`,
		files: recognizer.files
	};
}

/** The models that read `language`. */
export function textReaders(
	language: SourceLanguage,
	provider: ExecutionProvider
): ModelDefinition[] {
	return language === 'ja' ? [mangaOcr(provider)] : [PP_OCR_LINES, ppOcr(language)];
}

/** Every model that reads text on a device, each once. */
export function allTextReaders(provider: ExecutionProvider): ModelDefinition[] {
	return [mangaOcr(provider), PP_OCR_LINES, ppOcr('ko'), ppOcr('zh')];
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

/** Models every translation from `language` needs on a device, whatever the translator. */
export function pipelineModels(
	language: SourceLanguage,
	provider: ExecutionProvider
): ModelDefinition[] {
	return [DETECTOR, ...textReaders(language, provider), INPAINTER];
}
