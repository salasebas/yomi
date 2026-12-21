import { describe, expect, test } from 'bun:test';
import { boxBetween, captureRegion } from './area';

describe('captureRegion', () => {
	test('scales the area to device pixels', () => {
		const region = captureRegion(
			{ x: 100, y: 50, width: 300, height: 200 },
			{ width: 800, height: 600 },
			{ width: 1600, height: 1200 }
		);
		expect(region).toEqual({ x: 200, y: 100, width: 600, height: 400 });
	});

	test('leaves out the part of the area outside the viewport', () => {
		const region = captureRegion(
			{ x: -20, y: 500, width: 120, height: 200 },
			{ width: 800, height: 600 },
			{ width: 1600, height: 1200 }
		);
		expect(region).toEqual({ x: 0, y: 1000, width: 200, height: 200 });
	});
});

describe('boxBetween', () => {
	const viewport = { width: 800, height: 600 };

	test('a drag up and to the left selects the same rectangle as one down and to the right', () => {
		expect(boxBetween({ x: 300, y: 400 }, { x: 100, y: 150 }, viewport)).toEqual({
			x: 100,
			y: 150,
			width: 200,
			height: 250
		});
	});

	test('a drag past the edge of the viewport stops at the edge', () => {
		expect(boxBetween({ x: 100, y: 400 }, { x: 900, y: 700 }, viewport)).toEqual({
			x: 100,
			y: 400,
			width: 700,
			height: 200
		});
	});
});
