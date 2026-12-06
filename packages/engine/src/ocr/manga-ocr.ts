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
		private readonly crossKv: ort.InferenceSession,
		private readonly decoderStep: ort.InferenceSession,
		private readonly vocabulary: readonly string[]
	) {}

	/**
	 * The encoder and the cross-attention projection run on `provider`. The decoder step always runs
	 * on WASM: its int8 operators are faster there than its tiny steps are on WebGPU.
	 */
	static async load(provider: ExecutionProvider, onProgress?: ProgressListener): Promise<MangaOcr> {
		const [encoder, crossKv, decoderStep, vocabulary] = await loadModel(
			mangaOcr(provider),
			onProgress
		);
		if (!encoder || !crossKv || !decoderStep || !vocabulary)
			throw new Error('manga-ocr files are missing');
		return new MangaOcr(
			await createSession(encoder, provider),
			await createSession(crossKv, provider),
			await createSession(decoderStep, 'wasm'),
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
		const { last_hidden_state: hidden } = await this.encoder.run({
			pixel_values: new ort.Tensor('float32', input, [count, 3, INPUT_SIZE, INPUT_SIZE])
		});
		if (!hidden) throw new Error('manga-ocr encoder returned no hidden state');
		let { cross_kv: crossKv } = await this.crossKv.run({ encoder_hidden_states: hidden });
		if (!crossKv) throw new Error('manga-ocr returned no cross-attention keys and values');
		const [, layers = 0, pair = 0, heads = 0, , headSize = 0] = crossKv.dims;
		let selfKv: ort.Tensor = new ort.Tensor('float32', new Float32Array(0), [
			count,
			layers,
			pair,
			heads,
			0,
			headSize
		]);

		const sequences = boxes.map(() => [START_TOKEN]);
		let active = sequences;
		for (let length = 1; length < MAX_TOKENS && active.length > 0; length++) {
			const ids = BigInt64Array.from(active, (sequence) => BigInt(sequence.at(-1) ?? END_TOKEN));
			const decoded = await this.decoderStep.run({
				input_ids: new ort.Tensor('int64', ids, [active.length, 1]),
				self_kv: selfKv,
				cross_kv: crossKv
			});
			const logits = decoded.logits?.data;
			const present = decoded.present_self_kv;
			if (!(logits instanceof Float32Array) || !present)
				throw new Error('manga-ocr decoder returned no logits');
			selfKv = present;
			const vocabularySize = logits.length / active.length;
			const unfinished: number[] = [];
			const remaining: number[][] = [];
			active.forEach((sequence, item) => {
				const token =
					sequence.at(-1) === END_TOKEN
						? END_TOKEN
						: pickToken(
								logits.subarray(item * vocabularySize, (item + 1) * vocabularySize),
								bannedTokens(sequence)
							);
				sequence.push(token);
				if (token === END_TOKEN) return;
				unfinished.push(item);
				remaining.push(sequence);
			});
			if (unfinished.length === 0) break;
			if (length < FULL_BATCH_STEPS || unfinished.length === active.length) continue;
			selfKv = keepBatchItems(selfKv, unfinished);
			crossKv = keepBatchItems(crossKv, unfinished);
			active = remaining;
		}
		return sequences.map((sequence) => decodeTokens(sequence, this.vocabulary));
	}
}

/** Keeps the batch items at `items`, in ascending order, moving them to the front of the buffer. */
function keepBatchItems(tensor: ort.Tensor, items: readonly number[]): ort.Tensor {
	const { data } = tensor;
	const [batch = 0, ...rest] = tensor.dims;
	if (!(data instanceof Float32Array)) throw new Error('expected a float32 tensor');
	const itemSize = data.length / batch;
	items.forEach((item, index) => {
		if (item !== index) data.copyWithin(index * itemSize, item * itemSize, (item + 1) * itemSize);
	});
	return new ort.Tensor('float32', data.subarray(0, items.length * itemSize), [
		items.length,
		...rest
	]);
}
