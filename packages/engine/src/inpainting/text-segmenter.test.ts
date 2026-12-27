import { describe, expect, test } from 'bun:test';
import { pageMask, segmentTiles } from './text-segmenter';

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

test('a strip needs only the tiles covering the current strokes, including both sides of a seam', async () => {
	const starts: number[] = [];
	const maskFor = pageMask({ width: 10, height: 18 }, async (tile) => {
		starts.push(tile.y1);
		const data = new Uint8Array(100);
		data[tile.y1 === 0 ? 81 : 2] = 1;
		return { box: tile, data };
	});
	await maskFor({ x1: 0, y1: 0, x2: 10, y2: 8 });
	expect(starts).toEqual([0]);
	const seam = await maskFor({ x1: 0, y1: 8, x2: 10, y2: 9 });
	expect(seam.data.subarray(80, 84)).toEqual(Uint8Array.of(0, 1, 1, 0));
	await maskFor({ x1: 0, y1: 9, x2: 10, y2: 18 });
	expect(starts).toEqual([0, 8]);
});
