import { boxHeight, boxWidth, clampToImage, expand, type Box } from '../geometry';
import type { ExecutionProvider } from '../gpu';
import { readPixels, type PixelSource, type RgbaImage } from '../image';
import { INPAINTER } from '../models';
import { createSession, ort } from '../onnx';
import { loadModel, type ProgressListener } from '../storage/model-store';
import {
	dilationFor,
	grow,
	isCloseTo,
	letterMask,
	RING_WIDTH,
	textStrokes,
	uniformBandColor,
	type Mask,
	type Rgb
} from './mask';

/** Replacement pixels for `box`; pixels with alpha 0 keep the original image. */
export interface Patch {
	readonly box: Box;
	readonly pixels: ImageData;
}

/** Passes that smooth a fill at most; a fill usually settles in far fewer. */
const MAX_SMOOTHING_PASSES = 200;
/** A smoothing pass that moves no channel by this much ends the smoothing. */
const SMOOTHING_SETTLED = 0.5;

/**
 * Paints the marked pixels of `mask` from the pixels around them that are close to `color`, so the
 * shading of a painted background continues under the letters and the strokes of the artwork next
 * to them are not copied in. The pixels are painted ring by ring from the outside in, each from the
 * mean of its painted neighbors, then every painted pixel takes the mean of its neighbors until the
 * values settle, which smooths out the streaks the rings leave. A marked pixel those pixels cannot
 * reach takes `color`.
 */
function fillMask(image: RgbaImage, mask: Mask, color: Rgb): Patch {
	const area = clampToImage(expand(mask.box, RING_WIDTH), image);
	const width = boxWidth(area);
	const height = boxHeight(area);
	const maskWidth = boxWidth(mask.box);
	const maskHeight = boxHeight(mask.box);
	const painted = new Uint8Array(width * height);
	const marked = new Uint8Array(width * height);
	const rgb = new Float32Array(width * height * 3);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const index = y * width + x;
			const mx = x + area.x1 - mask.box.x1;
			const my = y + area.y1 - mask.box.y1;
			if (
				mx >= 0 &&
				mx < maskWidth &&
				my >= 0 &&
				my < maskHeight &&
				mask.data[my * maskWidth + mx]
			) {
				marked[index] = 1;
				continue;
			}
			const offset = ((y + area.y1) * image.width + x + area.x1) * 4;
			if (!isCloseTo(image.data, offset, color)) continue;
			painted[index] = 1;
			rgb.set(image.data.subarray(offset, offset + 3), index * 3);
		}
	}

	const neighbors = (index: number): number[] => {
		const x = index % width;
		const y = Math.floor(index / width);
		const found: number[] = [];
		for (let dy = Math.max(0, y - 1); dy <= Math.min(height - 1, y + 1); dy++) {
			for (let dx = Math.max(0, x - 1); dx <= Math.min(width - 1, x + 1); dx++) {
				if (dx !== x || dy !== y) found.push(dy * width + dx);
			}
		}
		return found;
	};
	const mean = (sources: readonly number[], channel: number): number =>
		sources.reduce((sum, other) => sum + (rgb[other * 3 + channel] ?? 0), 0) / sources.length;

	const filled: number[] = [];
	let ring = marked.reduce<number[]>((found, isMarked, index) => {
		if (isMarked && neighbors(index).some((other) => painted[other])) found.push(index);
		return found;
	}, []);
	while (ring.length > 0) {
		const colors = ring.map((index) => {
			const sources = neighbors(index).filter((other) => painted[other]);
			return [0, 1, 2].map((channel) => mean(sources, channel));
		});
		ring.forEach((index, position) => {
			rgb.set(colors[position] ?? color, index * 3);
			painted[index] = 1;
			marked[index] = 0;
		});
		filled.push(...ring);
		const next = new Set<number>();
		for (const index of ring) {
			for (const other of neighbors(index)) if (marked[other]) next.add(other);
		}
		ring = [...next];
	}

	const sourceStarts = new Uint32Array(filled.length + 1);
	const sources: number[] = [];
	filled.forEach((index, position) => {
		for (const other of neighbors(index)) if (painted[other]) sources.push(other);
		sourceStarts[position + 1] = sources.length;
	});
	for (let pass = 0; pass < MAX_SMOOTHING_PASSES; pass++) {
		let change = 0;
		for (let position = 0; position < filled.length; position++) {
			const index = filled[position] ?? 0;
			const start = sourceStarts[position] ?? 0;
			const end = sourceStarts[position + 1] ?? 0;
			for (let channel = 0; channel < 3; channel++) {
				let sum = 0;
				for (let source = start; source < end; source++) {
					sum += rgb[(sources[source] ?? 0) * 3 + channel] ?? 0;
				}
				const value = sum / (end - start);
				change = Math.max(change, Math.abs(value - (rgb[index * 3 + channel] ?? 0)));
				rgb[index * 3 + channel] = value;
			}
		}
		if (change < SMOOTHING_SETTLED) break;
	}

	const pixels = new ImageData(maskWidth, maskHeight);
	mask.data.forEach((isMarked, index) => {
		if (!isMarked) return;
		const x = (index % maskWidth) + mask.box.x1 - area.x1;
		const y = Math.floor(index / maskWidth) + mask.box.y1 - area.y1;
		const source = (y * width + x) * 3;
		const fill: Rgb = painted[y * width + x]
			? [rgb[source] ?? 0, rgb[source + 1] ?? 0, rgb[source + 2] ?? 0]
			: color;
		pixels.data.set(
			[Math.round(fill[0]), Math.round(fill[1]), Math.round(fill[2]), 255],
			index * 4
		);
	});
	return { box: mask.box, pixels };
}

/** MI-GAN, run on a crop around each mask with enough context for the surrounding artwork. */
export class Inpainter {
	private constructor(private readonly session: ort.InferenceSession) {}

	static async load(
		provider: ExecutionProvider,
		onProgress?: ProgressListener
	): Promise<Inpainter> {
		const [model] = await loadModel(INPAINTER, onProgress);
		if (!model) throw new Error('Inpainting model is missing');
		return new Inpainter(await createSession(model, provider));
	}

	async inpaint(image: PixelSource, mask: Mask): Promise<Patch> {
		const margin = Math.max(32, Math.max(boxWidth(mask.box), boxHeight(mask.box)) / 2);
		const context = clampToImage(expand(mask.box, margin), image);
		const width = boxWidth(context);
		const height = boxHeight(context);
		const plane = width * height;
		const pixels = readPixels(image, context).data;
		const rgb = new Uint8Array(3 * plane);
		const known = new Uint8Array(plane).fill(255);
		const maskWidth = boxWidth(mask.box);
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const index = y * width + x;
				rgb[index] = pixels[index * 4] ?? 0;
				rgb[plane + index] = pixels[index * 4 + 1] ?? 0;
				rgb[2 * plane + index] = pixels[index * 4 + 2] ?? 0;
				const mx = x + context.x1 - mask.box.x1;
				const my = y + context.y1 - mask.box.y1;
				if (mx >= 0 && mx < maskWidth && my >= 0 && mask.data[my * maskWidth + mx])
					known[index] = 0;
			}
		}
		const output = await this.session.run({
			image: new ort.Tensor('uint8', rgb, [1, 3, height, width]),
			mask: new ort.Tensor('uint8', known, [1, 1, height, width])
		});
		const result = output.result?.data;
		if (!(result instanceof Uint8Array)) throw new Error('Inpainting model returned no image');

		const patch = new ImageData(maskWidth, boxHeight(mask.box));
		mask.data.forEach((isText, index) => {
			if (!isText) return;
			const x = (index % maskWidth) + mask.box.x1 - context.x1;
			const y = Math.floor(index / maskWidth) + mask.box.y1 - context.y1;
			const source = y * width + x;
			patch.data.set(
				[result[source] ?? 0, result[plane + source] ?? 0, result[2 * plane + source] ?? 0, 255],
				index * 4
			);
		});
		return { box: mask.box, pixels: patch };
	}
}

/**
 * Removes the letters in `textBox` that `text`, the page's text pixels, marks: a fill of the
 * letters when the band around them is one color, the inpainting model otherwise.
 */
export async function removeLetters(
	source: PixelSource,
	pixels: RgbaImage,
	textBox: Box,
	text: Mask,
	inpainter: () => Promise<Inpainter>
): Promise<Patch> {
	const dilation = dilationFor(pixels);
	const strokes = textStrokes(pixels, textBox, dilation);
	const letters = letterMask(strokes, text, dilation);
	const color = uniformBandColor(pixels, letters);
	if (color) return fillMask(pixels, letters, color);
	return (await inpainter()).inpaint(source, grow(strokes, dilation));
}
