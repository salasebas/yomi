import { describe, expect, test } from 'bun:test';
import type { Box } from '../geometry';
import { tiles } from './tiles';
import {
	buildRegions,
	readingDirection,
	sortReadingOrder,
	suppressDuplicates,
	type Detection
} from './regions';

const box = (x1: number, y1: number, x2: number, y2: number): Box => ({ x1, y1, x2, y2 });

describe('sortReadingOrder', () => {
	test('reads a row from right to left, then the next row', () => {
		const topLeft = box(0, 0, 100, 100);
		const topRight = box(200, 10, 300, 90);
		const bottom = box(150, 300, 250, 400);
		expect(sortReadingOrder([bottom, topLeft, topRight], (item) => item, 'rtl')).toEqual([
			topRight,
			topLeft,
			bottom
		]);
	});

	test('reads a row from left to right on a left-to-right page', () => {
		const topLeft = box(0, 0, 100, 100);
		const topRight = box(200, 10, 300, 90);
		const bottom = box(150, 300, 250, 400);
		expect(sortReadingOrder([bottom, topRight, topLeft], (item) => item, 'ltr')).toEqual([
			topLeft,
			topRight,
			bottom
		]);
	});

	test('a box that only grazes the row starts a new row', () => {
		const tall = box(200, 0, 300, 200);
		const lowerLeft = box(0, 180, 100, 400);
		expect(sortReadingOrder([lowerLeft, tall], (item) => item, 'rtl')).toEqual([tall, lowerLeft]);
	});
});

describe('readingDirection', () => {
	const bubble: Detection = { kind: 'bubble', box: box(0, 0, 400, 100), score: 0.9 };
	const column: Detection = { kind: 'text_bubble', box: box(0, 0, 40, 200), score: 0.9 };
	const line: Detection = { kind: 'text_free', box: box(0, 0, 200, 40), score: 0.9 };

	test('reads Chinese right to left when most of its text runs in columns', () => {
		expect(readingDirection('zh', [bubble, column, column, line])).toBe('rtl');
	});

	test('reads Chinese left to right when most of its text runs in lines', () => {
		expect(readingDirection('zh', [bubble, column, line, line])).toBe('ltr');
	});
});

describe('buildRegions', () => {
	test('puts text inside the bubble that holds it and keeps outside text on its own', () => {
		const detections: Detection[] = [
			{ kind: 'bubble', box: box(500, 0, 700, 300), score: 0.9 },
			{ kind: 'text_bubble', box: box(560, 40, 640, 260), score: 0.9 },
			{ kind: 'text_free', box: box(0, 0, 80, 200), score: 0.8 }
		];
		expect(buildRegions(detections, 'rtl')).toEqual([
			{ kind: 'bubble', bubble: box(500, 0, 700, 300), texts: [box(560, 40, 640, 260)] },
			{ kind: 'free', texts: [box(0, 0, 80, 200)] }
		]);
	});

	test('orders the columns of one bubble from right to left', () => {
		const detections: Detection[] = [
			{ kind: 'bubble', box: box(0, 0, 300, 300), score: 0.9 },
			{ kind: 'text_bubble', box: box(40, 40, 120, 260), score: 0.9 },
			{ kind: 'text_bubble', box: box(160, 40, 240, 260), score: 0.9 }
		];
		const [region] = buildRegions(detections, 'rtl');
		expect(region?.texts).toEqual([box(160, 40, 240, 260), box(40, 40, 120, 260)]);
	});

	test('drops bubbles without text', () => {
		expect(buildRegions([{ kind: 'bubble', box: box(0, 0, 100, 100), score: 0.9 }], 'rtl')).toEqual(
			[]
		);
	});
});

describe('suppressDuplicates', () => {
	test('keeps the best of two overlapping boxes of the same kind, and boxes of other kinds', () => {
		const strong: Detection = { kind: 'text_bubble', box: box(0, 0, 100, 200), score: 0.9 };
		const weak: Detection = { kind: 'text_bubble', box: box(2, 4, 100, 190), score: 0.6 };
		const bubble: Detection = { kind: 'bubble', box: box(0, 0, 100, 200), score: 0.5 };
		expect(suppressDuplicates([weak, bubble, strong])).toEqual([strong, bubble]);
	});

	test('keeps one text box where the detector marks the same text inside and outside a bubble', () => {
		const inBubble: Detection = {
			kind: 'text_bubble',
			box: box(904, 1022, 1151, 1103),
			score: 0.73
		};
		const free: Detection = { kind: 'text_free', box: box(904, 1022, 1151, 1103), score: 0.58 };
		expect(suppressDuplicates([free, inBubble])).toEqual([inBubble]);
	});
});

describe('tiles', () => {
	test('a regular page is one tile', () => {
		expect(tiles({ width: 830, height: 1170 })).toEqual([box(0, 0, 830, 1170)]);
	});

	test('a webtoon strip is split into overlapping tiles that cover it', () => {
		const strip = { width: 800, height: 8000 };
		const parts = tiles(strip);
		expect(parts.length).toBeGreaterThan(1);
		expect(parts[0]?.y1).toBe(0);
		expect(parts.at(-1)?.y2).toBe(8000);
		for (const [index, part] of parts.entries()) {
			expect(part.y2 - part.y1).toBeLessThanOrEqual(2 * strip.width);
			const next = parts[index + 1];
			if (next) expect(next.y1).toBeLessThan(part.y2);
		}
	});
});
