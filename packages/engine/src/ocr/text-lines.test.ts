import { describe, expect, test } from 'bun:test';
import type { RgbaImage } from '../image';
import { findTextLines, splitAcrossLines } from './text-lines';

const GLYPH = 20;
const STROKE = 3;
const LETTER_GAP = 2;
const LINE_GAP = 10;
const MARGIN = 4;

function textBox(lines: readonly number[], vertical: boolean, stagger = 0): RgbaImage {
	const glyph = GLYPH;
	const longest = Math.max(...lines);
	const across = MARGIN * 2 + lines.length * glyph + (lines.length - 1) * LINE_GAP;
	const along = MARGIN * 2 + longest * glyph + (longest - 1) * LETTER_GAP;
	const width = vertical ? across : along;
	const height = vertical ? along : across;
	const data = new Uint8ClampedArray(width * height * 4).fill(255);
	lines.forEach((letters, line) => {
		const lineStart = vertical
			? width - MARGIN - (line + 1) * glyph - line * LINE_GAP
			: MARGIN + line * (glyph + LINE_GAP);
		for (let letter = 0; letter < letters; letter++) {
			const letterStart = MARGIN + letter * (glyph + LETTER_GAP) + line * stagger;
			const left = vertical ? lineStart : letterStart;
			const top = vertical ? letterStart : lineStart;
			for (let y = 0; y < glyph; y++) {
				for (let x = 0; x < glyph; x++) {
					const edge = Math.min(x, y, glyph - 1 - x, glyph - 1 - y);
					if (edge < STROKE) data.set([0, 0, 0], ((top + y) * width + left + x) * 4);
				}
			}
		}
	});
	return { width, height, data };
}

describe('findTextLines', () => {
	test('reads columns in a box wider than tall as vertical lines, from right to left', () => {
		const pixels = textBox([6, 6, 6, 6, 6], true);
		expect(pixels.width).toBeGreaterThan(pixels.height);
		const { vertical, lines } = findTextLines(pixels);
		expect(vertical).toBe(true);
		expect(lines).toHaveLength(5);
		expect(lines[0]?.x1).toBe(pixels.width - MARGIN - GLYPH);
		expect(lines[4]?.x1).toBe(MARGIN);
	});

	test('reads rows in a box taller than wide as horizontal lines, from top to bottom', () => {
		const pixels = textBox([6, 6, 6, 6, 6], false);
		expect(pixels.height).toBeGreaterThan(pixels.width);
		const { vertical, lines } = findTextLines(pixels);
		expect(vertical).toBe(false);
		expect(lines.map((line) => line.y1)).toEqual([0, 1, 2, 3, 4].map((line) => MARGIN + line * 30));
	});

	test('keeps staggered lines separate when their letter gaps do not line up', () => {
		for (const vertical of [false, true]) {
			for (const count of [3, 5]) {
				const result = findTextLines(textBox([count, count], vertical, 3));
				expect(result.vertical).toBe(vertical);
				expect(result.lines).toHaveLength(2);
			}
		}
	});

	test('measures each line from its first letter to its last', () => {
		const { lines } = findTextLines(textBox([6, 4, 2], true));
		expect(lines.map((line) => line.y2 - line.y1)).toEqual([6, 4, 2].map((n) => n * 22 - 2));
	});

	test('reads a single letter along the longer side of its box', () => {
		const letter = textBox([1], true);
		const tall = new Uint8ClampedArray(letter.data.length * 3).fill(255);
		tall.set(letter.data);
		const wide = new Uint8ClampedArray(tall.length).fill(255);
		for (let y = 0; y < letter.height; y++) {
			wide.set(
				letter.data.subarray(y * letter.width * 4, (y + 1) * letter.width * 4),
				y * letter.width * 3 * 4
			);
		}
		const height = letter.height * 3;
		expect(findTextLines({ width: letter.width, height, data: tall }).vertical).toBe(true);
		const width = letter.width * 3;
		expect(findTextLines({ width, height: letter.height, data: wide }).vertical).toBe(false);
	});

	test('leaves furigana beside a column out of the lines', () => {
		const text = textBox([6, 6], true);
		const furiganaWidth = GLYPH / 2;
		const width = text.width + furiganaWidth + LINE_GAP / 2;
		const data = new Uint8ClampedArray(width * text.height * 4).fill(255);
		for (let y = 0; y < text.height; y++) {
			data.set(text.data.subarray(y * text.width * 4, (y + 1) * text.width * 4), y * width * 4);
		}
		for (let y = MARGIN; y < MARGIN + GLYPH; y++) {
			for (let x = width - furiganaWidth; x < width; x++) data.set([0, 0, 0], (y * width + x) * 4);
		}
		expect(findTextLines({ width, height: text.height, data }).lines).toHaveLength(2);
	});
});

describe('splitAcrossLines', () => {
	test('gives each line as many letters as its length holds', () => {
		expect(splitAcrossLines('あいうえおかきくけこ', [1, 9])).toEqual(['あ', 'いうえおかきくけこ']);
		expect(splitAcrossLines('マフィア舐めんのも大概にしやがれ', [4, 5, 7])).toEqual([
			'マフィア',
			'舐めんのも',
			'大概にしやがれ'
		]);
	});

	test('gives every line a letter when there are letters enough', () => {
		expect(splitAcrossLines('あいう', [100, 1, 1])).toEqual(['あ', 'い', 'う']);
		expect(splitAcrossLines('あ', [1, 1])).toEqual(['あ', '']);
	});
});
