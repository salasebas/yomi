import type { Box } from '../geometry';
import { readRegion, type PixelSource } from '../image';
import { DETECTOR } from '../models';
import { createSession, ort } from '../onnx';
import { loadModel, type ProgressListener } from '../storage/model-store';
import { suppressDuplicates, type Detection, type DetectionKind } from './regions';
import { tiles } from './tiles';

const INPUT_SIZE = 640;
const MIN_SCORE = 0.45;
const KINDS: readonly DetectionKind[] = ['bubble', 'text_bubble', 'text_free'];

export class Detector {
	private constructor(private readonly session: ort.InferenceSession) {}

	/** Always on WASM: ONNX Runtime runs this int8 model's quantized operators faster there than on WebGPU. */
	static async load(onProgress?: ProgressListener): Promise<Detector> {
		const [model] = await loadModel(DETECTOR, onProgress);
		if (!model) throw new Error('Detector model is missing');
		return new Detector(await createSession(model, 'wasm'));
	}

	async detect(image: PixelSource): Promise<Detection[]> {
		const found: Detection[] = [];
		for (const tile of tiles(image)) {
			found.push(...(await this.detectTile(image, tile)));
		}
		return suppressDuplicates(found);
	}

	private async detectTile(image: PixelSource, tile: Box): Promise<Detection[]> {
		const pixels = readRegion(image, tile, INPUT_SIZE, INPUT_SIZE).data;
		const plane = INPUT_SIZE * INPUT_SIZE;
		const input = new Float32Array(3 * plane);
		for (let index = 0; index < plane; index++) {
			input[index] = (pixels[index * 4] ?? 0) / 255;
			input[plane + index] = (pixels[index * 4 + 1] ?? 0) / 255;
			input[2 * plane + index] = (pixels[index * 4 + 2] ?? 0) / 255;
		}
		const width = tile.x2 - tile.x1;
		const height = tile.y2 - tile.y1;
		const output = await this.session.run({
			images: new ort.Tensor('float32', input, [1, 3, INPUT_SIZE, INPUT_SIZE]),
			orig_target_sizes: new ort.Tensor(
				'int64',
				BigInt64Array.from([BigInt(Math.round(width)), BigInt(Math.round(height))]),
				[1, 2]
			)
		});
		const labels = output.labels?.data;
		const boxes = output.boxes?.data;
		const scores = output.scores?.data;
		if (!(
			labels instanceof BigInt64Array &&
			boxes instanceof Float32Array &&
			scores instanceof Float32Array
		)) {
			throw new Error('Detector returned unexpected outputs');
		}
		const detections: Detection[] = [];
		scores.forEach((score, index) => {
			const kind = KINDS[Number(labels[index])];
			if (score < MIN_SCORE || !kind) return;
			const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = boxes.subarray(index * 4, index * 4 + 4);
			detections.push({
				kind,
				score,
				box: {
					x1: Math.max(tile.x1, tile.x1 + x1),
					y1: Math.max(tile.y1, tile.y1 + y1),
					x2: Math.min(tile.x2, tile.x1 + x2),
					y2: Math.min(tile.y2, tile.y1 + y2)
				}
			});
		});
		return detections;
	}
}
