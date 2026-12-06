import type { Box, TranslatedPage } from '@yomi/engine';
import type { JobError, JobProgress } from './job';

/** Icons, avatars and thumbnails are smaller than this; manga pages are not. */
const MIN_NATURAL_SIDE = 300;
const MIN_DISPLAYED_SIDE = 200;

/** Where the image content is drawn, in document coordinates. */
export interface Placement {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

export interface DecodedPatch {
	readonly box: Box;
	readonly bitmap: ImageBitmap;
}

export type ImageStatus =
	| { readonly kind: 'idle' }
	| { readonly kind: 'working'; readonly jobId: string; readonly progress: JobProgress }
	| {
			readonly kind: 'done';
			readonly page: TranslatedPage;
			readonly patches: readonly DecodedPatch[];
	  }
	| { readonly kind: 'failed'; readonly error: JobError };

export function isLoaded(image: HTMLImageElement): boolean {
	return image.complete && image.naturalWidth > 0;
}

export function isMangaPage(image: HTMLImageElement): boolean {
	if (!isLoaded(image)) return false;
	const rect = image.getBoundingClientRect();
	return (
		Math.min(image.naturalWidth, image.naturalHeight) >= MIN_NATURAL_SIDE &&
		Math.min(rect.width, rect.height) >= MIN_DISPLAYED_SIDE
	);
}

export function imageUrl(image: HTMLImageElement): string {
	return image.currentSrc || image.src;
}

/** The rectangle the image's pixels fill, honoring `object-fit: contain` letterboxing. */
export function placementOf(image: HTMLImageElement): Placement {
	const rect = image.getBoundingClientRect();
	let { width, height } = rect;
	let left = rect.left + window.scrollX;
	let top = rect.top + window.scrollY;
	if (getComputedStyle(image).objectFit === 'contain' && image.naturalWidth > 0) {
		const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
		left += (width - image.naturalWidth * scale) / 2;
		top += (height - image.naturalHeight * scale) / 2;
		width = image.naturalWidth * scale;
		height = image.naturalHeight * scale;
	}
	return { left, top, width, height };
}

function samePlacement(a: Placement, b: Placement): boolean {
	return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

/** One `<img>` of the page that Yomi has translated, is translating, or is hovered. */
export class PageImage {
	readonly url: string;
	placement = $state<Placement>({ left: 0, top: 0, width: 0, height: 0 });
	status = $state<ImageStatus>({ kind: 'idle' });
	showOriginal = $state(false);

	constructor(readonly element: HTMLImageElement) {
		this.url = imageUrl(element);
		this.measure();
	}

	measure(): void {
		const next = placementOf(this.element);
		if (!samePlacement(next, this.placement)) this.placement = next;
	}

	get isVisible(): boolean {
		return this.element.isConnected && this.placement.width > 0 && this.placement.height > 0;
	}
}
