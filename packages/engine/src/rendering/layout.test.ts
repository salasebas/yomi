import { describe, expect, test } from 'bun:test';
import { fitText, LINE_HEIGHT, wrapText, type Measure } from './layout';

/** Every character is as wide as the font size, like a monospace font. */
const monospace: Measure = (text, fontSize) => [...text].length * fontSize;

describe('wrapText', () => {
	test('breaks between words to stay within the width', () => {
		expect(wrapText('I can work here', 6, 1, monospace).map((line) => line.text)).toEqual([
			'I can',
			'work',
			'here'
		]);
	});

	test('hyphenates a word longer than a line', () => {
		expect(wrapText('Aaaaaaargh!', 5, 1, monospace)).toEqual([
			{ text: 'Aaaa-', start: 0 },
			{ text: 'aaar-', start: 4 },
			{ text: 'gh!', start: 8 }
		]);
	});

	test('wraps text without spaces between characters, without hyphens', () => {
		expect(wrapText('あてが無いなら', 3, 1, monospace).map((line) => line.text)).toEqual([
			'あてが',
			'無いな',
			'ら'
		]);
	});
});

describe('fitText', () => {
	const area = { x1: 0, y1: 0, x2: 100, y2: 60 };

	test('uses the largest size at which every line fits', () => {
		const layout = fitText({
			text: 'Is that okay?',
			area,
			measure: monospace,
			minFontSize: 4,
			maxFontSize: 40
		});
		expect(layout.lines.every((line) => monospace(line.text, layout.fontSize) <= 100)).toBe(true);
		expect(layout.lines.length * layout.fontSize * LINE_HEIGHT).toBeLessThanOrEqual(60);
		const larger = layout.fontSize + 1;
		const largerLines = wrapText('Is that okay?', 100, larger, monospace);
		const largerFits =
			largerLines.every((line) => monospace(line.text, larger) <= 100) &&
			largerLines.length * larger * LINE_HEIGHT <= 60;
		expect(largerFits).toBe(false);
	});

	test('sets a smaller size rather than splitting a short word', () => {
		const layout = fitText({
			text: 'Ah?',
			area: { x1: 0, y1: 0, x2: 10, y2: 100 },
			measure: monospace,
			minFontSize: 2,
			maxFontSize: 40
		});
		expect(layout.lines.map((line) => line.text)).toEqual(['Ah?']);
	});

	test('falls back to the minimum size when nothing fits', () => {
		const layout = fitText({
			text: 'A very long sentence that cannot fit',
			area: { x1: 0, y1: 0, x2: 10, y2: 10 },
			measure: monospace,
			minFontSize: 2,
			maxFontSize: 10
		});
		expect(layout.fontSize).toBe(2);
	});
});
