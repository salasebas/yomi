import { area, boxHeight, boxWidth, intersection, type Box, type Size } from '../geometry';
import type { ExecutionProvider } from '../gpu';
import { readRegion, type PixelSource } from '../image';
import { TEXT_SEGMENTER } from '../models';
import { createSession, ort } from '../onnx';
import { loadModel, type ProgressListener } from '../storage/model-store';
import { grow, type Mask } from './mask';

const INPUT_SIZE = 1024;
const TEXT_PROBABILITY = 0.3;
/** A longer image splits into square tiles, so its text keeps enough pixels in the model's input. */
const MAX_TILE_ASPECT = 1.5;
const TILE_OVERLAP = 0.2;
/** Grows the mask past the scaling loss by this many pixels, so it covers every stroke edge. */
const EDGE_MARGIN = 1;

/** Splits an image longer than `MAX_TILE_ASPECT` times its width into overlapping squares. */
export function segmentTiles(size: Size): Box[] {
	const vertical = size.height >= size.width;
	const short = vertical ? size.width : size.height;
	const long = vertical ? size.height : size.width;
	if (long <= short * MAX_TILE_ASPECT) return [{ x1: 0, y1: 0, x2: size.width, y2: size.height }];
	const count = Math.ceil((long - short) / (short * (1 - TILE_OVERLAP))) + 1;
	const step = (long - short) / (count - 1);
	return Array.from({ length: count }, (_, index) => {
		const start = Math.round(index * step);
		return vertical
			? { x1: 0, y1: start, x2: size.width, y2: start + short }
			: { x1: start, y1: 0, x2: start + short, y2: size.height };
	});
}

/** comic-text-detector's text mask head: which pixels of a page are text. */
export class TextSegmenter {
	private constructor(private readonly session: ort.InferenceSession) {}

	static async load(
		provider: ExecutionProvider,
		onProgress?: ProgressListener
	): Promise<TextSegmenter> {
		const [model] = await loadModel(TEXT_SEGMENTER, onProgress);
		if (!model) throw new Error('Text mask model is missing');
		return new TextSegmenter(await createSession(model, provider));
	}

	/** The text pixels of `image`, as a mask over the whole image. */
	segment(image: PixelSource): Promise<Mask> {
		return this.maskFor(image)({ x1: 0, y1: 0, x2: image.width, y2: image.height });
	}

	maskFor(image: PixelSource) {
		return pageMask(image, (tile) => this.segmentTile(image, tile));
	}

	/** Scales `tile` to fit the model's square input, with the padding at the right and bottom. */
	private async segmentTile(image: PixelSource, tile: Box): Promise<Mask> {
		const tileWidth = boxWidth(tile);
		const tileHeight = boxHeight(tile);
		const scale = INPUT_SIZE / Math.max(tileWidth, tileHeight);
		const width = Math.round(tileWidth * scale);
		const height = Math.round(tileHeight * scale);
		const pixels = readRegion(image, tile, width, height).data;
		const plane = INPUT_SIZE * INPUT_SIZE;
		const input = new Float32Array(3 * plane);
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const source = (y * width + x) * 4;
				const target = y * INPUT_SIZE + x;
				input[target] = (pixels[source] ?? 0) / 255;
				input[plane + target] = (pixels[source + 1] ?? 0) / 255;
				input[2 * plane + target] = (pixels[source + 2] ?? 0) / 255;
			}
		}
		const output = await this.session.run({
			images: new ort.Tensor('float32', input, [1, 3, INPUT_SIZE, INPUT_SIZE])
		});
		const probability = output.seg?.data;
		if (!(probability instanceof Float32Array)) throw new Error('Text mask model returned no mask');
		const data = new Uint8Array(tileWidth * tileHeight);
		for (let y = 0; y < tileHeight; y++) {
			const row = Math.min(INPUT_SIZE - 1, Math.floor(y * scale)) * INPUT_SIZE;
			for (let x = 0; x < tileWidth; x++) {
				const column = Math.min(INPUT_SIZE - 1, Math.floor(x * scale));
				if ((probability[row + column] ?? 0) > TEXT_PROBABILITY) data[y * tileWidth + x] = 1;
			}
		}
		return grow({ box: tile, data }, Math.ceil(1 / scale) + EDGE_MARGIN);
	}
}

export function pageMask(size: Size, segment: (tile: Box) => Promise<Mask>) {
	const pending = new Set(segmentTiles(size));
	const data = new Uint8Array(size.width * size.height);
	const mask = { box: { x1: 0, y1: 0, x2: size.width, y2: size.height }, data };
	return async (box: Box) => {
		for (const tile of pending) {
			if (!area(intersection(box, tile))) continue;
			const text = await segment(tile);
			const width = boxWidth(tile);
			text.data.forEach((isText, index) => {
				if (!isText) return;
				const x = (index % width) + tile.x1;
				const y = Math.floor(index / width) + tile.y1;
				data[y * size.width + x] = 1;
			});
			pending.delete(tile);
		}
		return mask;
	};
}
