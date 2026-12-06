import { describe, expect, test } from 'bun:test';
import type { Box } from '../geometry';
import { findLines, orderLines } from './lines';

function box(x1: number, y1: number, x2: number, y2: number): Box {
	return { x1, y1, x2, y2 };
}

describe('findLines', () => {
	function map(width: number, height: number, areas: readonly (readonly [Box, number])[]) {
		const data = new Float32Array(width * height);
		for (const [area, score] of areas) {
			for (let y = area.y1; y < area.y2; y++)
				data.fill(score, y * width + area.x1, y * width + area.x2);
		}
		return { width, height, data };
	}

	test('grows a 20 × 4 kernel by area × 1.5 / perimeter = 2.5 px, as PaddleOCR unclips it', () => {
		expect(findLines(map(40, 20, [[box(10, 8, 30, 12), 0.9]]))).toEqual([
			box(7.5, 5.5, 32.5, 14.5)
		]);
	});

	test('drops areas whose mean score is under the box threshold', () => {
		expect(findLines(map(40, 20, [[box(10, 8, 30, 12), 0.5]]))).toEqual([]);
	});

	test('scores an area by its own pixels, not by the empty corners of its bounding box', () => {
		const corner = (x: number, y: number): [Box, number] => [box(x, y, x + 5, y + 5), 0.9];
		const lShape = map(40, 40, [
			corner(10, 10),
			corner(10, 15),
			corner(10, 20),
			corner(15, 20),
			corner(20, 20)
		]);
		expect(findLines(lShape)).toHaveLength(1);
	});

	test('keeps separate lines apart', () => {
		const lines = findLines(
			map(40, 30, [
				[box(5, 4, 35, 8), 0.9],
				[box(5, 18, 25, 22), 0.9]
			])
		);
		expect(lines).toHaveLength(2);
	});
});

describe('orderLines', () => {
	const bounds = box(0, 0, 100, 100);

	test('reads horizontal lines top to bottom and joins pieces of one line', () => {
		const first = box(30, 0, 60, 20);
		const rest = box(64, 2, 70, 18);
		const second = box(30, 30, 50, 50);
		expect(orderLines([second, rest, first], bounds).map(({ y1, y2 }) => [y1, y2])).toEqual([
			[0, 20],
			[30, 50]
		]);
	});

	test('reads vertical columns right to left', () => {
		const left = box(0, 30, 20, 100);
		const right = box(30, 30, 50, 80);
		expect(orderLines([left, right], bounds).map(({ x1 }) => x1)).toEqual([30, 0]);
	});

	test('splits the overlap of two neighboring lines at its middle', () => {
		const lines = orderLines([box(30, 0, 60, 24), box(30, 20, 60, 44)], bounds);
		expect(lines.map(({ y1, y2 }) => [y1, y2])).toEqual([
			[0, 22],
			[22, 44]
		]);
	});

	test('grows each line by its thickness at both ends, within the bounds', () => {
		expect(orderLines([box(30, 40, 60, 60)], bounds)).toEqual([box(10, 40, 80, 60)]);
		expect(orderLines([box(5, 40, 98, 60)], bounds)).toEqual([box(0, 40, 100, 60)]);
	});
});
