import { describe, expect, test } from 'bun:test';
import { segmentTiles } from './text-segmenter';

describe('segmentTiles', () => {
	test('keeps a manga page whole', () => {
		expect(segmentTiles({ width: 830, height: 1170 })).toEqual([
			{ x1: 0, y1: 0, x2: 830, y2: 1170 }
		]);
	});

	test('splits a long strip into overlapping squares that cover it', () => {
		const tiles = segmentTiles({ width: 830, height: 3510 });
		expect(tiles.length).toBeGreaterThan(1);
		for (const tile of tiles) {
			expect(tile.x2 - tile.x1).toBe(830);
			expect(tile.y2 - tile.y1).toBe(830);
		}
		expect(tiles[0]?.y1).toBe(0);
		expect(tiles.at(-1)?.y2).toBe(3510);
		for (const [index, tile] of tiles.slice(1).entries()) {
			expect(tile.y1).toBeLessThan(tiles[index]?.y2 ?? 0);
		}
	});
});
