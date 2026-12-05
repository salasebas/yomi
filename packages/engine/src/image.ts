import { boxHeight, boxWidth, type Box } from './geometry';

/** RGBA pixels, row-major. `ImageData` satisfies it. */
export interface RgbaImage {
	readonly width: number;
	readonly height: number;
	readonly data: Uint8ClampedArray;
}

export type PixelSource = ImageBitmap | OffscreenCanvas;

/** Draws `box` of `source` scaled to `width` × `height` and returns the pixels. */
export function readRegion(
	source: PixelSource,
	box: Box,
	width: number,
	height: number
): ImageData {
	const canvas = new OffscreenCanvas(width, height);
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('2D canvas is unavailable');
	context.imageSmoothingQuality = 'high';
	context.drawImage(source, box.x1, box.y1, boxWidth(box), boxHeight(box), 0, 0, width, height);
	return context.getImageData(0, 0, width, height);
}

export function readPixels(source: PixelSource, box: Box): ImageData {
	return readRegion(source, box, boxWidth(box), boxHeight(box));
}

export function luminance(data: Uint8ClampedArray, offset: number): number {
	return (
		0.299 * (data[offset] ?? 0) + 0.587 * (data[offset + 1] ?? 0) + 0.114 * (data[offset + 2] ?? 0)
	);
}
