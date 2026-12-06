import { describe, expect, test } from 'bun:test';
import type { Box } from '../geometry';
import { tiles } from './tiles';
import {
	buildRegions,
	readingIndex,
	sortReadingOrder,
	suppressDuplicates,
	type Detection,
	type TextRegion
} from './regions';

const box = (x1: number, y1: number, x2: number, y2: number): Box => ({ x1, y1, x2, y2 });

describe('sortReadingOrder', () => {
	test('reads a row from right to left, then the next row', () => {
		const topLeft = box(0, 0, 100, 100);
		const topRight = box(200, 10, 300, 90);
		const bottom = box(150, 300, 250, 400);
		expect(sortReadingOrder([bottom, topLeft, topRight], (item) => item)).toEqual([
			topRight,
			topLeft,
			bottom
		]);
	});

	test('a box that only grazes the row starts a new row', () => {
		const tall = box(200, 0, 300, 200);
		const lowerLeft = box(0, 180, 100, 400);
		expect(sortReadingOrder([lowerLeft, tall], (item) => item)).toEqual([tall, lowerLeft]);
	});
});

describe('buildRegions', () => {
	test('puts text inside the bubble that holds it and keeps outside text on its own', () => {
		const detections: Detection[] = [
			{ kind: 'bubble', box: box(500, 0, 700, 300), score: 0.9 },
			{ kind: 'text_bubble', box: box(560, 40, 640, 260), score: 0.9 },
			{ kind: 'text_free', box: box(0, 0, 80, 200), score: 0.8 }
		];
		expect(buildRegions(detections)).toEqual([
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
		const [region] = buildRegions(detections);
		expect(region?.texts).toEqual([box(160, 40, 240, 260), box(40, 40, 120, 260)]);
	});

	test('drops bubbles without text', () => {
		expect(buildRegions([{ kind: 'bubble', box: box(0, 0, 100, 100), score: 0.9 }])).toEqual([]);
	});
});

describe('suppressDuplicates', () => {
	test('keeps the best of two overlapping boxes of the same kind, and boxes of other kinds', () => {
		const strong: Detection = { kind: 'text_bubble', box: box(0, 0, 100, 200), score: 0.9 };
		const weak: Detection = { kind: 'text_bubble', box: box(2, 4, 100, 190), score: 0.6 };
		const bubble: Detection = { kind: 'bubble', box: box(0, 0, 100, 200), score: 0.5 };
		expect(suppressDuplicates([weak, bubble, strong])).toEqual([strong, bubble]);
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

describe('readingIndex', () => {
	const free = (x1: number, y1: number): TextRegion => ({
		kind: 'free',
		texts: [box(x1, y1, x1 + 100, y1 + 100)]
	});

	test('places a drawn region where a reader meets it: right to left, then down', () => {
		const regions = [free(400, 0), free(0, 0), free(400, 300), free(0, 300)];
		const drawn = {
			kind: 'bubble',
			bubble: box(200, 300, 300, 400),
			texts: [box(200, 300, 300, 400)]
		} as const;
		expect(readingIndex(regions, drawn)).toBe(3);
	});
});
