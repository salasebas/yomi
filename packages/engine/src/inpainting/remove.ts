import { boxHeight, boxWidth, clampToImage, expand, type Box } from '../geometry';
import type { ExecutionProvider } from '../gpu';
import { readPixels, type PixelSource, type RgbaImage } from '../image';
import { INPAINTER } from '../models';
import { createSession, ort } from '../onnx';
import { loadModel, type ProgressListener } from '../storage/model-store';
import {
	dilationFor,
	grow,
	letterMask,
	textMask,
	textStrokes,
	uniformBandColor,
	uniformRingColor,
	type Mask,
	type Rgb
} from './mask';

/**
 * How text is removed. `standard` fills text on a plain bubble with the bubble's color and runs
 * MI-GAN on the rest. `text-mask` first finds the text pixels of the page with comic-text-detector,
 * which tells letters from the artwork around them, so far more text takes the fill.
 */
export const TEXT_REMOVALS = ['standard', 'text-mask'] as const;
export type TextRemoval = (typeof TEXT_REMOVALS)[number];

export function isTextRemoval(value: unknown): value is TextRemoval {
	return TEXT_REMOVALS.some((removal) => removal === value);
}

/** Replacement pixels for `box`; pixels with alpha 0 keep the original image. */
export interface Patch {
	readonly box: Box;
	readonly pixels: ImageData;
}

export function flatFill(box: Box, color: Rgb): Patch {
	const pixels = new ImageData(boxWidth(box), boxHeight(box));
	for (let offset = 0; offset < pixels.data.length; offset += 4) {
		pixels.data.set([color[0], color[1], color[2], 255], offset);
	}
	return { box, pixels };
}

/** Paints the marked pixels of `mask` in `color` and keeps every other pixel. */
function fillMask(mask: Mask, color: Rgb): Patch {
	const pixels = new ImageData(boxWidth(mask.box), boxHeight(mask.box));
	mask.data.forEach((isMarked, index) => {
		if (isMarked) pixels.data.set([color[0], color[1], color[2], 255], index * 4);
	});
	return { box: mask.box, pixels };
}

/** MI-GAN, run on a crop around each mask with enough context for the surrounding artwork. */
export class Inpainter {
	private constructor(private readonly session: ort.InferenceSession) {}

	static async load(
		provider: ExecutionProvider,
		onProgress?: ProgressListener
	): Promise<Inpainter> {
		const [model] = await loadModel(INPAINTER, onProgress);
		if (!model) throw new Error('Inpainting model is missing');
		return new Inpainter(await createSession(model, provider));
	}

	async inpaint(image: PixelSource, mask: Mask): Promise<Patch> {
		const margin = Math.max(32, Math.max(boxWidth(mask.box), boxHeight(mask.box)) / 2);
		const context = clampToImage(expand(mask.box, margin), image);
		const width = boxWidth(context);
		const height = boxHeight(context);
		const plane = width * height;
		const pixels = readPixels(image, context).data;
		const rgb = new Uint8Array(3 * plane);
		const known = new Uint8Array(plane).fill(255);
		const maskWidth = boxWidth(mask.box);
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const index = y * width + x;
				rgb[index] = pixels[index * 4] ?? 0;
				rgb[plane + index] = pixels[index * 4 + 1] ?? 0;
				rgb[2 * plane + index] = pixels[index * 4 + 2] ?? 0;
				const mx = x + context.x1 - mask.box.x1;
				const my = y + context.y1 - mask.box.y1;
				if (mx >= 0 && mx < maskWidth && my >= 0 && mask.data[my * maskWidth + mx])
					known[index] = 0;
			}
		}
		const output = await this.session.run({
			image: new ort.Tensor('uint8', rgb, [1, 3, height, width]),
			mask: new ort.Tensor('uint8', known, [1, 1, height, width])
		});
		const result = output.result?.data;
		if (!(result instanceof Uint8Array)) throw new Error('Inpainting model returned no image');

		const patch = new ImageData(maskWidth, boxHeight(mask.box));
		mask.data.forEach((isText, index) => {
			if (!isText) return;
			const x = (index % maskWidth) + mask.box.x1 - context.x1;
			const y = Math.floor(index / maskWidth) + mask.box.y1 - context.y1;
			const source = y * width + x;
			patch.data.set(
				[result[source] ?? 0, result[plane + source] ?? 0, result[2 * plane + source] ?? 0, 255],
				index * 4
			);
		});
		return { box: mask.box, pixels: patch };
	}
}

/**
 * Removes the text in `textBox`: a flat fill when the band around the text is one color, the
 * inpainting model otherwise. `inpainter` loads only when a box needs it.
 */
export async function removeText(
	source: PixelSource,
	pixels: RgbaImage,
	textBox: Box,
	inpainter: () => Promise<Inpainter>
): Promise<Patch> {
	const dilation = dilationFor(pixels);
	const area = clampToImage(expand(textBox, dilation), pixels);
	const color = uniformRingColor(pixels, area);
	if (color) return flatFill(area, color);
	return (await inpainter()).inpaint(source, textMask(pixels, textBox, dilation));
}

/**
 * Removes the letters in `textBox` that `text`, the page's text pixels, marks: a fill of the
 * letters when the band around them is one color, the inpainting model otherwise.
 */
export async function removeLetters(
	source: PixelSource,
	pixels: RgbaImage,
	textBox: Box,
	text: Mask,
	inpainter: () => Promise<Inpainter>
): Promise<Patch> {
	const dilation = dilationFor(pixels);
	const strokes = textStrokes(pixels, textBox, dilation);
	const letters = letterMask(strokes, text, dilation);
	const color = uniformBandColor(pixels, letters);
	if (color) return fillMask(letters, color);
	return (await inpainter()).inpaint(source, grow(strokes, dilation));
}
