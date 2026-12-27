import { beforeAll, describe, expect, test } from 'bun:test';
import type { RgbaImage } from '../image';
import type { Mask } from './mask';
import { removeLetters } from './remove';

beforeAll(() => {
	// Bun has no ImageData; patches only need its constructor's shape.
	globalThis.ImageData ??= class {
		readonly data: Uint8ClampedArray;
		constructor(
			readonly width: number,
			readonly height: number
		) {
			this.data = new Uint8ClampedArray(width * height * 4);
		}
	} as unknown as typeof ImageData;
});

const size = 60;
const box = { x1: 20, y1: 20, x2: 40, y2: 40 };
/** A horizontal stroke across the text box, like the bar of a letter. */
const letter = (x: number, y: number) => x >= 24 && x <= 35 && (y === 29 || y === 30);

function page(gray: (x: number, y: number) => number): RgbaImage {
	const data = new Uint8ClampedArray(size * size * 4);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const value = gray(x, y);
			data.set([value, value, value, 255], (y * size + x) * 4);
		}
	}
	return { width: size, height: size, data };
}

const text: Mask = {
	box: { x1: 0, y1: 0, x2: size, y2: size },
	data: Uint8Array.from({ length: size * size }, (_, index) =>
		letter(index % size, Math.floor(index / size)) ? 1 : 0
	)
};

async function clean(image: RgbaImage) {
	const patch = await removeLetters(
		image,
		box,
		async () => text,
		() => {
			throw new Error('The letters should take a fill, not the inpainter');
		}
	);
	return (x: number, y: number) => {
		const width = patch.box.x2 - patch.box.x1;
		const offset = ((y - patch.box.y1) * width + (x - patch.box.x1)) * 4;
		return { gray: patch.pixels.data[offset] ?? 0, alpha: patch.pixels.data[offset + 3] ?? 0 };
	};
}

describe('removeLetters', () => {
	test('continues a shaded background under the letters', async () => {
		const background = (x: number) => Math.round(140 + 1.5 * x);
		const at = await clean(page((x, y) => (letter(x, y) ? 20 : background(x))));
		for (const x of [24, 29, 35]) {
			expect(at(x, 30).alpha).toBe(255);
			expect(Math.abs(at(x, 30).gray - background(x))).toBeLessThanOrEqual(2);
		}
	});

	test('repaints the compression noise around letters on a flat background', async () => {
		const reach = (x: number, y: number) =>
			Math.max(Math.max(24 - x, x - 35, 0), Math.max(29 - y, y - 30, 0));
		const noisy = page((x, y) => (letter(x, y) ? 20 : reach(x, y) <= 3 ? 241 : 250));
		const at = await clean(noisy);
		for (const [x, y] of [
			[30, 26],
			[30, 33],
			[21, 29]
		] as const) {
			expect(at(x, y).alpha).toBe(255);
			expect(at(x, y).gray).toBeGreaterThanOrEqual(249);
		}
		expect(at(30, 22).alpha).toBe(0);
	});

	test('keeps artwork near the letters that is not compression noise', async () => {
		const shadow = (x: number, y: number) => x >= 29 && x <= 31 && y >= 23 && y <= 24;
		const at = await clean(page((x, y) => (letter(x, y) ? 20 : shadow(x, y) ? 190 : 250)));
		expect(at(30, 24).alpha).toBe(0);
	});

	test('keeps an outline next to the letters out of the fill', async () => {
		const outline = (x: number) => x === 37;
		const at = await clean(page((x, y) => (letter(x, y) || outline(x) ? 10 : 245)));
		expect(at(35, 30).gray).toBeGreaterThanOrEqual(240);
		expect(at(37, 30).alpha).toBe(0);
	});
});
