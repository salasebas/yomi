import type { Box, TargetLanguage, TranslatedPage } from '@yomi/engine';
import type { ViewportRect } from './area';
import type { EncodedPatch, JobError, JobProgress } from './job';

/** Icons, avatars and thumbnails are smaller than this; manga pages are not. */
const MIN_NATURAL_SIDE = 300;
const MIN_DISPLAYED_SIDE = 200;

/** A rectangle in document coordinates. */
export interface Rect {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** Where the image is, in three nested parts. */
export interface Placement {
	/** Where its pixels are drawn. */
	readonly content: Rect;
	/** The part of `content` that the image's box and its ancestors do not clip. */
	readonly frame: Rect;
	/** The part of `frame` that no bar pinned over the page covers. */
	readonly visible: Rect;
}

export interface DecodedPatch {
	readonly box: Box;
	readonly bitmap: ImageBitmap;
}

/** What the overlay draws: the translated regions of a page and the patches that clear their text. */
export interface Drawing {
	readonly page: TranslatedPage;
	readonly patches: readonly DecodedPatch[];
	/** The language of the translations, which the settings may no longer name. */
	readonly targetLanguage: TargetLanguage;
}

/** A whole translation without its decoded pixels, which take many times more memory. */
export interface FinishedTranslation {
	readonly bubblesOnly: boolean;
	readonly page: TranslatedPage;
	readonly targetLanguage: TargetLanguage;
	/** The patches as the job sent them, to draw the image again at full resolution. */
	readonly encodedPatches: readonly EncodedPatch[];
}

export type ImageStatus =
	| { readonly kind: 'idle' }
	| {
			readonly kind: 'working';
			readonly jobId: string;
			readonly progress: JobProgress;
			/** The bubbles translated so far, until the whole page is; `undefined` before the first. */
			readonly drawing: Drawing | undefined;
	  }
	| ({ readonly kind: 'done' } & Drawing & FinishedTranslation)
	| { readonly kind: 'failed'; readonly error: JobError };

/** The translation to draw: whole once the job ends, the bubbles so far while it works. */
export function drawingOf(
	status:
		| ImageStatus
		| ({ readonly kind: 'done' } & Drawing & Omit<FinishedTranslation, 'bubblesOnly'>)
): Drawing | undefined {
	if (status.kind === 'done') return status;
	return status.kind === 'working' ? status.drawing : undefined;
}

/** Saving the translated image as a file. */
export type DownloadStatus =
	| { readonly kind: 'idle' }
	| { readonly kind: 'saving' }
	| { readonly kind: 'failed'; readonly message: string };

export function isMangaPage(image: HTMLImageElement): boolean {
	if (!image.complete || image.naturalWidth === 0) return false;
	const rect = image.getBoundingClientRect();
	return (
		Math.min(image.naturalWidth, image.naturalHeight) >= MIN_NATURAL_SIDE &&
		Math.min(rect.width, rect.height) >= MIN_DISPLAYED_SIDE
	);
}

export function imageUrl(image: HTMLImageElement): string {
	return image.currentSrc || image.src;
}

function sourceOf(image: HTMLImageElement): string {
	return `${image.src} ${image.srcset}`;
}

export function placementOf(image: HTMLImageElement): Placement {
	const box = documentRect(image.getBoundingClientRect());
	const content = contentRect(image, box);
	return placeOver(image, content, intersect(content, box));
}

/** Places `content`, of which its own box shows `shown`, over the page's `anchor`. */
export function placeOver(anchor: Element, content: Rect, shown = content): Placement {
	const frame = clipByAncestors(anchor, shown);
	return { content, frame, visible: clipByPinnedBars(anchor, frame) };
}

/** The smallest element holding all of `rect`, starting from what the page draws at its center. */
export function anchorUnder(rect: ViewportRect): Element {
	const drawn = document
		.elementsFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
		.find(
			(element) =>
				!isReaderUi(element) &&
				(element.matches(REPLACED) || isPainted(element) || isScroller(element))
		);
	for (let element = drawn; element; element = element.parentElement ?? undefined) {
		const box = element.getBoundingClientRect();
		if (
			box.left <= rect.x + 1 &&
			box.top <= rect.y + 1 &&
			box.right >= rect.x + rect.width - 1 &&
			box.bottom >= rect.y + rect.height - 1
		)
			return element;
	}
	return document.documentElement;
}

/** Elements that draw a picture without a background of their own. */
const REPLACED = 'img, canvas, video, svg, iframe, object, embed';

function isScroller(element: Element): boolean {
	const { overflowX, overflowY } = getComputedStyle(element);
	const scrolls = /^(auto|scroll)$/;
	return (
		(scrolls.test(overflowY) && element.scrollHeight > element.clientHeight) ||
		(scrolls.test(overflowX) && element.scrollWidth > element.clientWidth)
	);
}

/** The element whose shadow root holds the reader when it runs on someone else's page. */
export const READER_HOST = 'yomi-reader';

function isReaderUi(element: Element): boolean {
	return element.closest(`${READER_HOST}, [data-yomi-in-page]`) !== null;
}

export function documentRect(rect: Rect): Rect {
	return {
		left: rect.left + window.scrollX,
		top: rect.top + window.scrollY,
		width: rect.width,
		height: rect.height
	};
}

/** The rectangle the image's pixels fill inside `box`, honoring `object-fit` and `object-position`. */
function contentRect(image: HTMLImageElement, box: Rect): Rect {
	const style = getComputedStyle(image);
	const { naturalWidth, naturalHeight } = image;
	if (style.objectFit === 'fill' || naturalWidth === 0 || naturalHeight === 0) return box;
	const scale = objectFitScale(
		style.objectFit,
		box.width / naturalWidth,
		box.height / naturalHeight
	);
	const width = naturalWidth * scale;
	const height = naturalHeight * scale;
	const [x = '50%', y = '50%'] = style.objectPosition.split(' ');
	return {
		left: box.left + positionOffset(x, box.width - width),
		top: box.top + positionOffset(y, box.height - height),
		width,
		height
	};
}

function objectFitScale(objectFit: string, scaleX: number, scaleY: number): number {
	switch (objectFit) {
		case 'contain':
			return Math.min(scaleX, scaleY);
		case 'cover':
			return Math.max(scaleX, scaleY);
		case 'none':
			return 1;
		case 'scale-down':
			return Math.min(1, scaleX, scaleY);
		default:
			throw new Error(`Unknown object-fit: ${objectFit}`);
	}
}

/** Resolves one axis of a computed `object-position`; edge offsets and `calc()` count as centered. */
function positionOffset(value: string, free: number): number {
	const match = /^(-?[\d.]+)(px|%)$/.exec(value);
	if (!match) return free / 2;
	const amount = Number(match[1]);
	return match[2] === '%' ? (free * amount) / 100 : amount;
}

/** Shrinks `rect` to the padding boxes of the ancestors whose `overflow` clips it. */
function clipByAncestors(anchor: Element, rect: Rect): Rect {
	let clipped = rect;
	for (
		let element = anchor.parentElement;
		element && element !== document.body && element !== document.documentElement;
		element = element.parentElement
	) {
		const style = getComputedStyle(element);
		const clipsX = style.overflowX !== 'visible';
		const clipsY = style.overflowY !== 'visible';
		if (!clipsX && !clipsY) continue;
		const padding = paddingBox(element);
		clipped = intersect(clipped, {
			left: clipsX ? padding.left : clipped.left,
			top: clipsY ? padding.top : clipped.top,
			width: clipsX ? padding.width : clipped.width,
			height: clipsY ? padding.height : clipped.height
		});
	}
	return clipped;
}

/** Shrinks `rect` to what lies between the headers and footers that stay in place while `anchor` scrolls under them. */
function clipByPinnedBars(anchor: Element, rect: Rect): Rect {
	const left = Math.max(rect.left - window.scrollX, 0);
	const right = Math.min(rect.left - window.scrollX + rect.width, window.innerWidth);
	let top = rect.top - window.scrollY;
	let bottom = top + rect.height;
	if (left >= right || bottom <= 0 || top >= window.innerHeight) return rect;

	const barAt = (y: number) =>
		pinnedCoversAt(anchor, (left + right) / 2, y).find(
			(cover) => cover.left <= left + 1 && cover.right >= right - 1
		);
	// Clipping one bar away can reveal another, such as filters pinned under a header.
	while (top < bottom) {
		const bar = barAt(Math.max(top, 0) + 1);
		if (!bar || bar.bottom <= top) break;
		top = bar.bottom;
	}
	while (top < bottom) {
		const bar = barAt(Math.min(bottom, window.innerHeight) - 1);
		if (!bar || bar.top >= bottom) break;
		bottom = bar.top;
	}
	return { ...rect, top: top + window.scrollY, height: Math.max(0, bottom - top) };
}

/** The painted surfaces over `anchor` at a viewport point that are fixed or sticky, topmost first. */
export function pinnedCoversAt(anchor: Element, x: number, y: number): DOMRect[] {
	const stack = document.elementsFromPoint(x, y).filter((element) => !isReaderUi(element));
	const end = stack.includes(anchor)
		? stack.indexOf(anchor)
		: stack.findIndex((element) => !isPinnedOver(element, anchor));
	return stack
		.slice(0, Math.max(0, end))
		.filter((element) => isPainted(element) && isPinnedOver(element, anchor))
		.map((element) => element.getBoundingClientRect());
}

function isPainted(element: Element): boolean {
	const { backgroundColor, backgroundImage, backdropFilter } = getComputedStyle(element);
	const transparent = /^rgba\(.*, 0\)$|\/ 0\)$/.test(backgroundColor);
	return (
		(!transparent || backgroundImage !== 'none' || backdropFilter !== 'none') &&
		element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
	);
}

/** Whether `element` stays in place while the page scrolls. */
export function isPinned(element: Element): boolean {
	return isPinnedOver(element, document.documentElement);
}

/** A viewer that is itself fixed holds the anchor, so only what is pinned apart from it counts. */
function isPinnedOver(element: Element, anchor: Element): boolean {
	for (
		let current: Element | null = element;
		current && !current.contains(anchor);
		current = current.parentElement
	) {
		if (/^(fixed|sticky)$/.test(getComputedStyle(current).position)) return true;
	}
	return false;
}

function paddingBox(element: HTMLElement): Rect {
	const rect = element.getBoundingClientRect();
	const scaleX = element.offsetWidth > 0 ? rect.width / element.offsetWidth : 1;
	const scaleY = element.offsetHeight > 0 ? rect.height / element.offsetHeight : 1;
	return documentRect({
		left: rect.left + element.clientLeft * scaleX,
		top: rect.top + element.clientTop * scaleY,
		width: element.clientWidth * scaleX,
		height: element.clientHeight * scaleY
	});
}

export function intersect(a: Rect, b: Rect): Rect {
	const left = Math.max(a.left, b.left);
	const top = Math.max(a.top, b.top);
	const right = Math.min(a.left + a.width, b.left + b.width);
	const bottom = Math.min(a.top + a.height, b.top + b.height);
	return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

function sameRect(a: Rect, b: Rect): boolean {
	return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

export function samePlacement(a: Placement, b: Placement): boolean {
	return (
		sameRect(a.content, b.content) && sameRect(a.visible, b.visible) && sameRect(a.frame, b.frame)
	);
}

/** One `<img>` of the page that Yomi has translated, is translating, or is hovered. */
export class PageImage {
	readonly url: string;
	placement = $state<Placement>({
		content: { left: 0, top: 0, width: 0, height: 0 },
		frame: { left: 0, top: 0, width: 0, height: 0 },
		visible: { left: 0, top: 0, width: 0, height: 0 }
	});
	status = $state.raw<ImageStatus>({ kind: 'idle' });
	download = $state.raw<DownloadStatus>({ kind: 'idle' });
	showOriginal = $state(false);

	/** The width the image's pixels were last drawn at. A viewer that shows one page at a time gives the others none. */
	shownWidth = 0;

	private readonly source: string;

	constructor(readonly element: HTMLImageElement) {
		this.url = imageUrl(element);
		this.source = sourceOf(element);
		this.measure();
	}

	/** The element left the page, or shows another picture. `currentSrc` only changes once the new picture loads, so the `src` and `srcset` attributes are compared too. */
	get isStale(): boolean {
		return (
			!this.element.isConnected ||
			sourceOf(this.element) !== this.source ||
			imageUrl(this.element) !== this.url
		);
	}
	measure(): void {
		const next = placementOf(this.element);
		if (next.content.width > 0) this.shownWidth = next.content.width;
		if (!samePlacement(next, this.placement)) this.placement = next;
	}

	get isVisible(): boolean {
		const { visible } = this.placement;
		return this.element.isConnected && visible.width > 0 && visible.height > 0;
	}
}
