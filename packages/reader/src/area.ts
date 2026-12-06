import { blobToDataUrl } from './base64';

/** A rectangle of the viewport, in CSS pixels. */
export interface ViewportRect {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

export interface Size {
	readonly width: number;
	readonly height: number;
}

/** A drag shorter than this on either side is a click, not an area. */
export const MIN_AREA_SIDE = 16;

/**
 * The rectangle from one corner of a drag to the other, whichever way it went, cut to the
 * viewport: the capture shows nothing past its edges.
 */
export function dragRect(
	from: { x: number; y: number },
	to: { x: number; y: number },
	viewport: Size
): ViewportRect {
	const clampX = (x: number) => Math.min(Math.max(x, 0), viewport.width);
	const clampY = (y: number) => Math.min(Math.max(y, 0), viewport.height);
	const [x1, x2] = [clampX(from.x), clampX(to.x)];
	const [y1, y2] = [clampY(from.y), clampY(to.y)];
	return {
		x: Math.min(x1, x2),
		y: Math.min(y1, y2),
		width: Math.abs(x2 - x1),
		height: Math.abs(y2 - y1)
	};
}

/**
 * The pixels of `rect` in a capture of the whole viewport. The capture is at device pixels, so
 * its scale comes from comparing its size with the viewport's; the part of `rect` outside the
 * viewport is left out.
 */
export function captureRegion(rect: ViewportRect, viewport: Size, capture: Size): ViewportRect {
	const scaleX = capture.width / viewport.width;
	const scaleY = capture.height / viewport.height;
	const left = Math.max(0, Math.round(rect.x * scaleX));
	const top = Math.max(0, Math.round(rect.y * scaleY));
	const right = Math.min(capture.width, Math.round((rect.x + rect.width) * scaleX));
	const bottom = Math.min(capture.height, Math.round((rect.y + rect.height) * scaleY));
	return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** Cuts `rect` out of a capture of the viewport, as a PNG `data:` URL a job can carry. */
export async function cropCapture(capture: ImageBitmap, rect: ViewportRect): Promise<string> {
	const region = captureRegion(
		rect,
		{ width: window.innerWidth, height: window.innerHeight },
		capture
	);
	if (region.width === 0 || region.height === 0) throw new Error('The area is outside the tab.');
	const canvas = new OffscreenCanvas(region.width, region.height);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('2D canvas is unavailable');
	context.drawImage(
		capture,
		region.x,
		region.y,
		region.width,
		region.height,
		0,
		0,
		region.width,
		region.height
	);
	return blobToDataUrl(await canvas.convertToBlob({ type: 'image/png' }));
}
