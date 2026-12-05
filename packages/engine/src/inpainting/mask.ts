import { boxHeight, boxWidth, clampToImage, expand, type Box, type Size } from '../geometry';
import { luminance, type RgbaImage } from '../image';

/** Text pixels (1) inside `box`, a whole-pixel rectangle in image coordinates. */
export interface Mask {
	readonly box: Box;
	readonly data: Uint8Array;
}

export type Rgb = readonly [number, number, number];

const RING_WIDTH = 4;
const RING_TOLERANCE = 24;
const RING_UNIFORM_SHARE = 0.9;

/** How far the mask grows past the strokes to cover anti-aliasing, scaled with the image. */
export function dilationFor(size: Size): number {
	return Math.max(2, Math.round(Math.max(size.width, size.height) / 400));
}

/** Otsu's threshold over a 256-bin histogram: values at or below it form the dark class. */
export function otsuThreshold(histogram: ArrayLike<number>): number {
	let total = 0;
	let sum = 0;
	for (let value = 0; value < 256; value++) {
		total += histogram[value] ?? 0;
		sum += value * (histogram[value] ?? 0);
	}
	let darkCount = 0;
	let darkSum = 0;
	let best = 0;
	let bestVariance = -1;
	for (let value = 0; value < 256; value++) {
		darkCount += histogram[value] ?? 0;
		if (darkCount === 0) continue;
		const lightCount = total - darkCount;
		if (lightCount === 0) break;
		darkSum += value * (histogram[value] ?? 0);
		const darkMean = darkSum / darkCount;
		const lightMean = (sum - darkSum) / lightCount;
		const variance = darkCount * lightCount * (darkMean - lightMean) ** 2;
		if (variance > bestVariance) {
			bestVariance = variance;
			best = value;
		}
	}
	return best;
}

function dilate(data: Uint8Array, width: number, height: number, radius: number): Uint8Array {
	const horizontal = new Uint8Array(data.length);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (!data[y * width + x]) continue;
			for (let dx = Math.max(0, x - radius); dx <= Math.min(width - 1, x + radius); dx++) {
				horizontal[y * width + dx] = 1;
			}
		}
	}
	const result = new Uint8Array(data.length);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (!horizontal[y * width + x]) continue;
			for (let dy = Math.max(0, y - radius); dy <= Math.min(height - 1, y + radius); dy++) {
				result[dy * width + x] = 1;
			}
		}
	}
	return result;
}

/**
 * Marks the text strokes inside `textBox`: the minority side of Otsu's threshold, which is the
 * dark side for dark text on a light background and the light side for light text on dark. The
 * strokes are then grown by `dilation` pixels.
 */
export function textMask(image: RgbaImage, textBox: Box, dilation: number): Mask {
	const inner = clampToImage(textBox, image);
	const box = clampToImage(expand(textBox, dilation), image);
	const width = boxWidth(box);
	const height = boxHeight(box);
	const histogram = new Uint32Array(256);
	for (let y = inner.y1; y < inner.y2; y++) {
		for (let x = inner.x1; x < inner.x2; x++) {
			const value = Math.round(luminance(image.data, (y * image.width + x) * 4));
			histogram[value] = (histogram[value] ?? 0) + 1;
		}
	}
	const threshold = otsuThreshold(histogram);
	let dark = 0;
	for (let value = 0; value <= threshold; value++) dark += histogram[value] ?? 0;
	const darkIsText = dark * 2 <= boxWidth(inner) * boxHeight(inner);

	const strokes = new Uint8Array(width * height);
	for (let y = inner.y1; y < inner.y2; y++) {
		for (let x = inner.x1; x < inner.x2; x++) {
			const isDark = luminance(image.data, (y * image.width + x) * 4) <= threshold;
			if (isDark === darkIsText) strokes[(y - box.y1) * width + (x - box.x1)] = 1;
		}
	}
	return { box, data: dilate(strokes, width, height, dilation) };
}

/**
 * The color of the band just outside `area` when nearly all of it is one color, which is the case
 * for text on a plain bubble. Undefined when the band has texture or lines.
 */
export function uniformRingColor(image: RgbaImage, area: Box): Rgb | undefined {
	const inner = clampToImage(area, image);
	const outer = clampToImage(expand(area, RING_WIDTH), image);
	const channels: [number[], number[], number[]] = [[], [], []];
	for (let y = outer.y1; y < outer.y2; y++) {
		for (let x = outer.x1; x < outer.x2; x++) {
			if (x >= inner.x1 && x < inner.x2 && y >= inner.y1 && y < inner.y2) continue;
			const offset = (y * image.width + x) * 4;
			channels[0].push(image.data[offset] ?? 0);
			channels[1].push(image.data[offset + 1] ?? 0);
			channels[2].push(image.data[offset + 2] ?? 0);
		}
	}
	const count = channels[0].length;
	if (count === 0) return undefined;
	const median = channels.map(
		(values) => [...values].sort((a, b) => a - b)[Math.floor(count / 2)] ?? 0
	);
	const [r = 0, g = 0, b = 0] = median;
	let close = 0;
	for (let index = 0; index < count; index++) {
		const near =
			Math.abs((channels[0][index] ?? 0) - r) <= RING_TOLERANCE &&
			Math.abs((channels[1][index] ?? 0) - g) <= RING_TOLERANCE &&
			Math.abs((channels[2][index] ?? 0) - b) <= RING_TOLERANCE;
		if (near) close += 1;
	}
	return close / count >= RING_UNIFORM_SHARE ? [r, g, b] : undefined;
}
