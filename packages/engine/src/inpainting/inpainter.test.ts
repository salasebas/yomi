import { beforeAll, describe, expect, test } from 'bun:test';
import type { RgbaImage } from '../image';
import { Inpainter } from './inpainter';
import type { Mask } from './mask';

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

interface Run {
	readonly image: { data: Float32Array; dims: readonly number[] };
	readonly mask: { data: Float32Array; dims: readonly number[] };
}

/** A model that paints each pixel with its own column in red and its own row in green. */
function coordinateModel() {
	const runs: Run[] = [];
	const session = {
		async run(feeds: Record<string, unknown>) {
			const input = feeds as unknown as Run;
			runs.push(input);
			const [, , height = 0, width = 0] = input.image.dims;
			const inpainted = new Float32Array(3 * height * width);
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					inpainted[y * width + x] = x / 127.5 - 1;
					inpainted[height * width + y * width + x] = y / 127.5 - 1;
				}
			}
			return { inpainted: { data: inpainted } };
		}
	};
	return {
		runs,
		inpainter: new Inpainter(session as unknown as ConstructorParameters<typeof Inpainter>[0])
	};
}

const width = 40;
const height = 30;
/** A page of gray 200 whose last column is black, where the letters of the mask end. */
const page: RgbaImage = {
	width,
	height,
	data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, index) =>
		index % 4 === 3 ? 255 : Math.floor(index / 4) % width === width - 1 ? 0 : 200
	)
};
const box = { x1: 30, y1: 10, x2: 40, y2: 20 };
const mask: Mask = { box, data: new Uint8Array(10 * 10).fill(1) };

describe('Inpainter', () => {
	test('gives the model a crop of at least 72 pixels a side, a multiple of 8, near an image corner', async () => {
		const { runs, inpainter } = coordinateModel();
		await inpainter.inpaint(page, mask);
		expect(runs[0]?.image.dims).toEqual([1, 3, 72, 72]);
		expect(runs[0]?.mask.dims).toEqual([1, 1, 72, 72]);
	});

	test('marks the letters as the hole and zeroes them, and scales the rest to -1..1', async () => {
		const { runs, inpainter } = coordinateModel();
		await inpainter.inpaint(page, mask);
		const run = runs[0];
		const plane = 72 * 72;
		const at = (x: number, y: number) => y * 72 + x;
		expect(run?.mask.data[at(35, 15)]).toBe(1);
		expect(run?.image.data[at(35, 15)]).toBe(0);
		expect(run?.mask.data[at(5, 5)]).toBe(0);
		expect(run?.image.data[at(5, 5)]).toBeCloseTo(200 / 127.5 - 1, 5);
		expect(run?.image.data[plane + at(5, 5)]).toBeCloseTo(200 / 127.5 - 1, 5);
	});

	test('pads a letter at the image edge as hole, and artwork as artwork', async () => {
		const { runs, inpainter } = coordinateModel();
		await inpainter.inpaint(page, mask);
		const run = runs[0];
		expect(run?.mask.data[15 * 72 + 60]).toBe(1);
		expect(run?.image.data[15 * 72 + 60]).toBe(0);
		expect(run?.mask.data[5 * 72 + 60]).toBe(0);
		expect(run?.image.data[5 * 72 + 60]).toBe(-1);
	});

	test('writes the model output into the patch at the letters only, in page coordinates', async () => {
		const { inpainter } = coordinateModel();
		const lettersAtCorner: Mask = {
			box,
			data: Uint8Array.from({ length: 100 }, (_, index) => (index === 0 || index === 99 ? 1 : 0))
		};
		const patch = await inpainter.inpaint(page, lettersAtCorner);
		expect(patch.box).toEqual(box);
		const pixel = (index: number) => Array.from(patch.pixels.data.slice(index * 4, index * 4 + 4));
		expect(pixel(0)).toEqual([30, 10, 128, 255]);
		expect(pixel(99).slice(0, 2)).toEqual([39, 19]);
		expect(pixel(99)[3]).toBe(255);
		expect(pixel(1)[3]).toBe(0);
	});

	test('crops around the mask at an offset inside a larger page', async () => {
		const { runs, inpainter } = coordinateModel();
		const large: RgbaImage = {
			width: 120,
			height: 100,
			data: Uint8ClampedArray.from({ length: 120 * 100 * 4 }, (_, index) => {
				const pixel = Math.floor(index / 4);
				return [pixel % 120, Math.floor(pixel / 120), 0, 255][index % 4] ?? 0;
			})
		};
		const inside = { x1: 50, y1: 40, x2: 60, y2: 50 };
		const patch = await inpainter.inpaint(large, {
			box: inside,
			data: Uint8Array.from({ length: 100 }, (_, index) => (index === 0 ? 1 : 0))
		});
		expect(runs[0]?.image.dims).toEqual([1, 3, 80, 80]);
		expect(runs[0]?.mask.data[32 * 80 + 32]).toBe(1);
		expect(runs[0]?.mask.data[32 * 80 + 33]).toBe(0);
		expect(runs[0]?.mask.data[50 * 50 + 50]).toBe(0);
		expect(runs[0]?.image.data[6 * 80 + 5]).toBeCloseTo((18 + 5) / 127.5 - 1, 5);
		expect(runs[0]?.image.data[80 * 80 + 6 * 80 + 5]).toBeCloseTo((8 + 6) / 127.5 - 1, 5);
		expect(Array.from(patch.pixels.data.slice(0, 4))).toEqual([32, 32, 128, 255]);
	});

	describe('on a crop of more than 512 × 512 pixels', () => {
		const fullPageCrop = (width: number, height: number, x: number, y: number) => {
			const box = { x1: 32, y1: 32, x2: width - 32, y2: height - 32 };
			const maskWidth = width - 64;
			const data = new Uint8Array(maskWidth * (height - 64));
			data[(y - box.y1) * maskWidth + x - box.x1] = 1;
			return {
				page: { width, height, data: new Uint8ClampedArray(width * height * 4).fill(200) },
				mask: { box, data },
				letter: (y - box.y1) * maskWidth + x - box.x1
			};
		};

		test('scales a 2,048 × 512 crop to the same area, 1,024 × 256, and maps the fill back to the page', async () => {
			const { runs, inpainter } = coordinateModel();
			const { page, mask, letter } = fullPageCrop(2048, 512, 400, 300);
			const patch = await inpainter.inpaint(page, mask);
			expect(runs[0]?.image.dims).toEqual([1, 3, 256, 1024]);
			expect(Array.from(patch.pixels.data.slice(letter * 4, letter * 4 + 4))).toEqual([
				200, 150, 128, 255
			]);
		});

		test('leaves a tall crop of less area unscaled, such as a 240 × 1,064 shout', async () => {
			const { runs, inpainter } = coordinateModel();
			const { page, mask } = fullPageCrop(240, 1064, 100, 500);
			await inpainter.inpaint(page, mask);
			expect(runs[0]?.image.dims).toEqual([1, 3, 1064, 240]);
		});

		test('marks a scaled pixel as hole when any letter falls in it', async () => {
			const { runs, inpainter } = coordinateModel();
			const { page, mask } = fullPageCrop(2048, 512, 33, 33);
			await inpainter.inpaint(page, mask);
			const run = runs[0];
			expect(run?.mask.data[16 * 1024 + 16]).toBe(1);
			expect(run?.image.data[16 * 1024 + 16]).toBe(0);
			expect(run?.mask.data[16 * 1024 + 17]).toBe(0);
		});
	});
});
