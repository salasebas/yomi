import type { Box } from '../geometry';
import { luminance, readRegion, type PixelSource } from '../image';
import type { ExecutionProvider } from '../gpu';
import { mangaOcr } from '../models';
import { createSession, ort } from '../onnx';
import { loadModel, type ProgressListener } from '../storage/model-store';
import {
	bannedTokens,
	decodeTokens,
	END_TOKEN,
	MAX_TOKENS,
	parseVocabulary,
	pickToken,
	START_TOKEN
} from './tokens';

const INPUT_SIZE = 224;
/** Boxes decoded together; a page rarely has more, and it bounds the memory of one run. */
const BATCH_SIZE = 16;
const FULL_BATCH_STEPS = 24;

/** Japanese OCR for manga: a ViT encoder and a character decoder, decoded greedily. */
export class MangaOcr {
	private constructor(
		private readonly encoder: ort.InferenceSession,
		private readonly decoder: ort.InferenceSession,
		private readonly vocabulary: readonly string[]
	) {}

	/**
	 * The encoder runs on `provider`. The decoder always runs on WASM: its int8 operators are faster
	 * there, and the fp16 decoders in the repository fail to load in ONNX Runtime Web.
	 */
	static async load(provider: ExecutionProvider, onProgress?: ProgressListener): Promise<MangaOcr> {
		const [encoder, decoder, vocabulary] = await loadModel(mangaOcr(provider), onProgress);
		if (!encoder || !decoder || !vocabulary) throw new Error('manga-ocr files are missing');
		return new MangaOcr(
			await createSession(encoder, provider),
			await createSession(decoder, 'wasm'),
			parseVocabulary(new TextDecoder().decode(vocabulary))
		);
	}

	/** Reads every box of a page, decoding them together in batches. */
	async read(image: PixelSource, boxes: readonly Box[]): Promise<string[]> {
		const texts: string[] = [];
		for (let start = 0; start < boxes.length; start += BATCH_SIZE) {
			texts.push(...(await this.readBatch(image, boxes.slice(start, start + BATCH_SIZE))));
		}
		return texts;
	}

	private async readBatch(image: PixelSource, boxes: readonly Box[]): Promise<string[]> {
		const count = boxes.length;
		const plane = INPUT_SIZE * INPUT_SIZE;
		const input = new Float32Array(count * 3 * plane);
		boxes.forEach((box, item) => {
			const pixels = readRegion(image, box, INPUT_SIZE, INPUT_SIZE).data;
			const offset = item * 3 * plane;
			for (let index = 0; index < plane; index++) {
				const gray = Math.round(luminance(pixels, index * 4)) / 127.5 - 1;
				input[offset + index] = gray;
				input[offset + plane + index] = gray;
				input[offset + 2 * plane + index] = gray;
			}
		});
		const encoded = await this.encoder.run({
			pixel_values: new ort.Tensor('float32', input, [count, 3, INPUT_SIZE, INPUT_SIZE])
		});
		const hidden = encoded.last_hidden_state;
		if (!(hidden?.data instanceof Float32Array))
			throw new Error('manga-ocr encoder returned no float32 hidden state');
		const hiddenData = hidden.data;
		const hiddenRowSize = hiddenData.length / count;
		let encoderHiddenStates = hidden;

		const sequences = boxes.map(() => [START_TOKEN]);
		let active = sequences;
		for (let length = 1; length < MAX_TOKENS && active.length > 0; length++) {
			const ids = new BigInt64Array(active.length * length);
			active.forEach((sequence, item) => {
				sequence.forEach((token, position) => (ids[item * length + position] = BigInt(token)));
			});
			const decoded = await this.decoder.run({
				input_ids: new ort.Tensor('int64', ids, [active.length, length]),
				encoder_hidden_states: encoderHiddenStates
			});
			const logits = decoded.logits?.data;
			if (!(logits instanceof Float32Array))
				throw new Error('manga-ocr decoder returned no logits');
			const vocabularySize = logits.length / (active.length * length);
			const compact = length >= FULL_BATCH_STEPS;
			const remaining: number[][] = [];
			active.forEach((sequence, item) => {
				const last = (item * length + length - 1) * vocabularySize;
				const token =
					sequence.at(-1) === END_TOKEN
						? END_TOKEN
						: pickToken(logits.subarray(last, last + vocabularySize), bannedTokens(sequence));
				sequence.push(token);
				if (token === END_TOKEN) return;

				const nextItem = remaining.length;
				if (compact && nextItem !== item) {
					hiddenData.copyWithin(
						nextItem * hiddenRowSize,
						item * hiddenRowSize,
						(item + 1) * hiddenRowSize
					);
				}
				remaining.push(sequence);
			});
			if (remaining.length === 0) break;
			if (!compact) continue;
			if (remaining.length < active.length) {
				encoderHiddenStates = new ort.Tensor(
					'float32',
					hiddenData.subarray(0, remaining.length * hiddenRowSize),
					[remaining.length, ...hidden.dims.slice(1)]
				);
			}
			active = remaining;
		}
		return sequences.map((sequence) => decodeTokens(sequence, this.vocabulary));
	}
}
