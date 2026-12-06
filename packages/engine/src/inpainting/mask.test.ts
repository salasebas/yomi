import { describe, expect, test } from 'bun:test';
import type { RgbaImage } from '../image';
import {
	letterMask,
	otsuThreshold,
	textMask,
	textStrokes,
	uniformBandColor,
	uniformRingColor,
	type Mask
} from './mask';

function image(width: number, height: number, color: (x: number, y: number) => number): RgbaImage {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const value = color(x, y);
			data.set([value, value, value, 255], (y * width + x) * 4);
		}
	}
	return { width, height, data };
}

const box = { x1: 10, y1: 10, x2: 30, y2: 30 };

describe('otsuThreshold', () => {
	test('splits a two-tone histogram between its tones', () => {
		const histogram = Array.from({ length: 256 }, () => 0);
		histogram[20] = 100;
		histogram[230] = 300;
		const threshold = otsuThreshold(histogram);
		expect(threshold).toBeGreaterThanOrEqual(20);
		expect(threshold).toBeLessThan(230);
	});
});

describe('textMask', () => {
	test('marks dark strokes on a light bubble', () => {
		const page = image(40, 40, (x) => (x === 20 ? 0 : 255));
		const mask = textMask(page, box, 1);
		const width = mask.box.x2 - mask.box.x1;
		const at = (x: number, y: number) => mask.data[(y - mask.box.y1) * width + (x - mask.box.x1)];
		expect(at(20, 20)).toBe(1);
		expect(at(21, 20)).toBe(1);
		expect(at(25, 20)).toBe(0);
	});

	test('marks light strokes on a dark background', () => {
		const page = image(40, 40, (x) => (x === 20 ? 255 : 0));
		const mask = textMask(page, box, 0);
		const width = mask.box.x2 - mask.box.x1;
		expect(mask.data[(20 - mask.box.y1) * width + (20 - mask.box.x1)]).toBe(1);
		expect(mask.data[(20 - mask.box.y1) * width + (25 - mask.box.x1)]).toBe(0);
	});
});

describe('uniformRingColor', () => {
	test('returns the color around text on a plain bubble', () => {
		const page = image(40, 40, (x, y) => (x >= 12 && x < 28 && y >= 12 && y < 28 ? 0 : 250));
		expect(uniformRingColor(page, box)).toEqual([250, 250, 250]);
	});

	test('rejects text over hatching', () => {
		const page = image(40, 40, (x) => (x % 2 === 0 ? 0 : 255));
		expect(uniformRingColor(page, box)).toBeUndefined();
	});
});

/** A mask over a `size` × `size` page that marks the pixels `marked` accepts. */
function pageMask(size: number, marked: (x: number, y: number) => boolean): Mask {
	const data = new Uint8Array(size * size);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) if (marked(x, y)) data[y * size + x] = 1;
	}
	return { box: { x1: 0, y1: 0, x2: size, y2: size }, data };
}

function marks(mask: Mask, x: number, y: number): boolean {
	const width = mask.box.x2 - mask.box.x1;
	return mask.data[(y - mask.box.y1) * width + (x - mask.box.x1)] === 1;
}

describe('letterMask', () => {
	const letter = (x: number, y: number) => Math.abs(x - 20) <= 1 && Math.abs(y - 20) <= 1;
	const outline = (x: number) => x === 23;
	const page = image(40, 40, (x, y) => (letter(x, y) || outline(x) ? 0 : 255));
	const strokes = textStrokes(page, box, 2);
	const letters = letterMask(strokes, pageMask(40, letter), 2);

	test('covers the letter and the pixels around it', () => {
		expect(marks(letters, 20, 20)).toBe(true);
		expect(marks(letters, 17, 20)).toBe(true);
	});

	test('keeps the artwork that crosses the text box', () => {
		expect(marks(letters, 23, 20)).toBe(false);
		expect(marks(letters, 23, 12)).toBe(false);
	});
});

describe('uniformBandColor', () => {
	const letter = (x: number, y: number) => Math.abs(x - 20) <= 1 && Math.abs(y - 20) <= 1;

	test('returns the color around letters on a plain bubble', () => {
		const page = image(40, 40, (x, y) => (letter(x, y) ? 0 : 250));
		const letters = letterMask(textStrokes(page, box, 2), pageMask(40, letter), 2);
		expect(uniformBandColor(page, letters)).toEqual([250, 250, 250]);
	});

	test('fills letters whose text box also holds a piece of the outline', () => {
		const page = image(40, 40, (x, y) => (letter(x, y) || x >= 28 ? 0 : 255));
		const letters = letterMask(textStrokes(page, box, 2), pageMask(40, letter), 2);
		expect(uniformRingColor(page, box)).toBeUndefined();
		expect(uniformBandColor(page, letters)).toEqual([255, 255, 255]);
	});

	test('rejects letters over screentone', () => {
		const page = image(40, 40, (x, y) => (letter(x, y) || (x + y) % 3 === 0 ? 0 : 250));
		const letters = letterMask(textStrokes(page, box, 2), pageMask(40, letter), 2);
		expect(uniformBandColor(page, letters)).toBeUndefined();
	});
});
