import { boxHeight, boxWidth, clampToImage, expand, type Box, type Size } from '../geometry';
import { luminance, type RgbaImage } from '../image';

/** Text pixels (1) inside `box`, a whole-pixel rectangle in image coordinates. */
export interface Mask {
	readonly box: Box;
	readonly data: Uint8Array;
}

export type Rgb = readonly [number, number, number];

/** Width in pixels of the band around text whose color decides whether the text takes a fill. */
export const RING_WIDTH = 4;
/** How far from the band's color a pixel can be and still count as the same color. */
export const RING_TOLERANCE = 24;
/** The tolerance of a flat band: the white of a bubble with nothing but compression noise. */
export const FLAT_TOLERANCE = 12;
/** How far past the letters, in dilations, a flat band's compression noise is repainted. */
export const HAZE_REACH = 2;
/** A pixel this close to the band's color shows no noise, so it keeps its value. */
const HAZE_FLOOR = 6;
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

/** Grows the marked pixels of `mask` by `radius` pixels, inside its box. */
export function grow(mask: Mask, radius: number): Mask {
	return {
		box: mask.box,
		data: dilate(mask.data, boxWidth(mask.box), boxHeight(mask.box), radius)
	};
}

/**
 * Marks the text strokes inside `textBox`: the minority side of Otsu's threshold, which is the
 * dark side for dark text on a light background and the light side for light text on dark. The
 * mask covers `textBox` grown by `margin` pixels, so there is room to grow the strokes.
 */
export function textStrokes(image: RgbaImage, textBox: Box, margin: number): Mask {
	const inner = clampToImage(textBox, image);
	const box = clampToImage(expand(textBox, margin), image);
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
	return { box, data: strokes };
}

/**
 * The pixels to repaint so the letters among `strokes` disappear: the strokes that `text` marks,
 * grown by `dilation`, without the other strokes. The other strokes belong to the artwork, such as
 * a bubble outline that crosses the text box, so they keep their pixels.
 */
export function letterMask(strokes: Mask, text: Mask, dilation: number): Mask {
	const width = boxWidth(strokes.box);
	const isText = (index: number) => {
		const x = (index % width) + strokes.box.x1 - text.box.x1;
		const y = Math.floor(index / width) + strokes.box.y1 - text.box.y1;
		return text.data[y * boxWidth(text.box) + x] === 1;
	};
	const letters = strokes.data.map((isStroke, index) => (isStroke && isText(index) ? 1 : 0));
	const grown = grow({ box: strokes.box, data: letters }, dilation).data;
	return {
		box: strokes.box,
		data: grown.map((marked, index) =>
			marked && !(strokes.data[index] && !letters[index]) ? 1 : 0
		)
	};
}

/**
 * `letters` plus the pixels within `reach` of them that differ a little from the `color` of the
 * band: the noise that JPEG compression spreads around letters on a flat background. A pixel far
 * from the color belongs to the artwork, so it stays, and so does a pixel next to a stroke that is
 * not a letter.
 */
export function withHaze(
	image: RgbaImage,
	strokes: Mask,
	letters: Mask,
	color: Rgb,
	reach: number
): Mask {
	const width = boxWidth(letters.box);
	const height = boxHeight(letters.box);
	const artwork = dilate(
		strokes.data.map((isStroke, index) => (isStroke && !letters.data[index] ? 1 : 0)),
		width,
		height,
		1
	);
	const near = dilate(letters.data, width, height, reach);
	const data = letters.data.map((isLetter, index) => {
		if (isLetter) return 1;
		if (!near[index] || artwork[index]) return 0;
		const x = (index % width) + letters.box.x1;
		const y = Math.floor(index / width) + letters.box.y1;
		const offset = (y * image.width + x) * 4;
		const isNoise =
			!isCloseTo(image.data, offset, color, HAZE_FLOOR) &&
			isCloseTo(image.data, offset, color, RING_TOLERANCE);
		return isNoise ? 1 : 0;
	});
	return { box: letters.box, data };
}

/**
 * The color of the band just outside the marked pixels of `mask` when nearly all of it is within
 * `tolerance` of one color, which is the case for letters on a plain bubble. Undefined when the
 * band has texture or lines, or when `mask` marks nothing.
 */
export function uniformBandColor(
	image: RgbaImage,
	mask: Mask,
	tolerance = RING_TOLERANCE
): Rgb | undefined {
	const outer = clampToImage(expand(mask.box, RING_WIDTH), image);
	const width = boxWidth(outer);
	const marked = new Uint8Array(width * boxHeight(outer));
	const maskWidth = boxWidth(mask.box);
	mask.data.forEach((isMarked, index) => {
		if (!isMarked) return;
		const x = (index % maskWidth) + mask.box.x1 - outer.x1;
		const y = Math.floor(index / maskWidth) + mask.box.y1 - outer.y1;
		marked[y * width + x] = 1;
	});
	const band = dilate(marked, width, boxHeight(outer), RING_WIDTH);
	const offsets: number[] = [];
	band.forEach((inBand, index) => {
		if (!inBand || marked[index]) return;
		const x = (index % width) + outer.x1;
		const y = Math.floor(index / width) + outer.y1;
		offsets.push((y * image.width + x) * 4);
	});
	return dominantColor(image, offsets, tolerance);
}

/** The median color of the pixels at `offsets` when nearly all of them are within `tolerance` of it. */
function dominantColor(
	image: RgbaImage,
	offsets: readonly number[],
	tolerance: number
): Rgb | undefined {
	const count = offsets.length;
	if (count === 0) return undefined;
	const median = [0, 1, 2].map(
		(channel) =>
			offsets.map((offset) => image.data[offset + channel] ?? 0).sort((a, b) => a - b)[
				Math.floor(count / 2)
			] ?? 0
	);
	const [r = 0, g = 0, b = 0] = median;
	const color: Rgb = [r, g, b];
	let close = 0;
	for (const offset of offsets) if (isCloseTo(image.data, offset, color, tolerance)) close += 1;
	return close / count >= RING_UNIFORM_SHARE ? color : undefined;
}

/** Whether the pixel at `offset` is within `tolerance` of `color` on every channel. */
export function isCloseTo(
	data: Uint8ClampedArray,
	offset: number,
	color: Rgb,
	tolerance: number
): boolean {
	return (
		Math.abs((data[offset] ?? 0) - color[0]) <= tolerance &&
		Math.abs((data[offset + 1] ?? 0) - color[1]) <= tolerance &&
		Math.abs((data[offset + 2] ?? 0) - color[2]) <= tolerance
	);
}
