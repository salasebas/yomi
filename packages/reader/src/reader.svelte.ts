import { boxBetween, cropCapture, MIN_AREA_SIDE, type ViewportRect } from './area';
import { base64ToBytes, blobToDataUrl } from './base64';
import type { ReaderHost, ReaderSettings, TabCapture } from './host';
import type { CacheMode, EncodedPatch } from './job';
import { PageArea } from './page-area.svelte';
import { imageUrl, isMangaPage, PageImage } from './page-image.svelte';
import type { DecodedPatch, Placement, Translation } from './translation.svelte';

/** Jobs a tab keeps in flight while translating a site automatically. */
const AUTO_CONCURRENCY = 2;

async function decodePatches(patches: readonly EncodedPatch[]): Promise<DecodedPatch[]> {
	return Promise.all(
		patches.map(async (patch) => ({
			box: patch.box,
			bitmap: await createImageBitmap(new Blob([base64ToBytes(patch.png)], { type: 'image/png' }))
		}))
	);
}

/** A `blob:` URL belongs to the page's origin, so a job that runs elsewhere gets its bytes instead. */
async function transferableUrl(url: string): Promise<string> {
	if (!url.startsWith('blob:')) return url;
	return blobToDataUrl(await (await fetch(url)).blob());
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** Resolves once the browser has painted the DOM as it is now. */
function afterPaint(): Promise<void> {
	return new Promise((resolve) =>
		requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
	);
}

const SCROLL_AREA_INTO_VIEW = 'Scroll the area into view to translate it again.';

/** The part of `area` inside the viewport, or `undefined` when too little of it shows to capture. */
function visibleBox(area: PageArea): ViewportRect | undefined {
	const shown = area.viewportRect();
	const box = boxBetween(
		shown,
		{ x: shown.x + shown.width, y: shown.y + shown.height },
		{ width: window.innerWidth, height: window.innerHeight }
	);
	return box.width >= MIN_AREA_SIDE && box.height >= MIN_AREA_SIDE ? box : undefined;
}

function contains(placement: Placement, x: number, y: number): boolean {
	return (
		x >= placement.left &&
		x < placement.left + placement.width &&
		y >= placement.top &&
		y < placement.top + placement.height
	);
}

function imageAt(x: number, y: number): HTMLImageElement | undefined {
	for (const element of document.elementsFromPoint(x, y)) {
		if (element instanceof HTMLImageElement && isMangaPage(element)) return element;
	}
	return undefined;
}

/** Where the user is in selecting an area of the tab. */
export type AreaSelection =
	| { readonly kind: 'off' }
	| { readonly kind: 'selecting'; readonly capture: TabCapture }
	| { readonly kind: 'failed'; readonly message: string };

/**
 * Finds the page's manga images and the areas the user selects, translates them through its
 * host, and tracks each one.
 */
export class Reader {
	/** Images with a translation, a job or an error, in the order they were started. */
	images = $state<PageImage[]>([]);
	/** Areas the user selected, oldest first. */
	areas = $state<PageArea[]>([]);
	hovered = $state<Translation | undefined>();
	selection = $state.raw<AreaSelection>({ kind: 'off' });
	/** The reader hides everything it draws while the tab is captured. */
	capturing = $state(false);
	settings: ReaderSettings;

	private readonly known = new WeakMap<HTMLImageElement, PageImage>();
	private readonly resizes = new ResizeObserver(() => this.scheduleMeasure());
	private readonly visible = new Set<HTMLImageElement>();
	private readonly intersections = new IntersectionObserver(
		(entries) => this.onIntersect(entries),
		{
			rootMargin: '50% 0px'
		}
	);
	private readonly mutations = new MutationObserver(() => this.observeImages());
	private readonly onImageLoad = (event: Event) => {
		if (event.target instanceof HTMLImageElement) this.pumpAutoTranslate();
	};
	private running = false;
	private measuring = false;
	private pointer?: { x: number; y: number };

	constructor(
		private readonly host: ReaderHost,
		settings: ReaderSettings
	) {
		this.settings = $state(settings);
	}

	get fontUrl(): string {
		return this.host.fontUrl;
	}

	openSettings(): void {
		this.host.openSettings();
	}

	get isSelecting(): boolean {
		return this.selection.kind === 'selecting';
	}

	get shown(): PageImage[] {
		const hovered = this.hovered;
		return hovered instanceof PageImage && !this.images.includes(hovered)
			? [...this.images, hovered]
			: this.images;
	}

	private get autoTranslate(): boolean {
		return this.settings.autoTranslate;
	}

	updateSettings(settings: ReaderSettings): void {
		const wasAuto = this.autoTranslate;
		this.settings = settings;
		if (this.autoTranslate && !wasAuto) this.startAutoTranslate();
		if (!this.autoTranslate && wasAuto) this.stopAutoTranslate();
	}

	start(): () => void {
		this.running = true;
		const onPointerMove = (event: PointerEvent) => {
			const scheduled = this.pointer !== undefined;
			this.pointer = { x: event.clientX, y: event.clientY };
			if (!scheduled) requestAnimationFrame(() => this.updateHover());
		};
		const onScroll = () => this.scheduleMeasure();
		const onLeave = () => (this.hovered = undefined);
		window.addEventListener('pointermove', onPointerMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		window.addEventListener('scroll', onScroll, { capture: true, passive: true });
		window.addEventListener('resize', onScroll, { passive: true });
		const interval = setInterval(() => this.measure(), 1000);
		if (this.autoTranslate) this.startAutoTranslate();
		return () => {
			this.running = false;
			window.removeEventListener('pointermove', onPointerMove);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			window.removeEventListener('scroll', onScroll, { capture: true });
			window.removeEventListener('resize', onScroll);
			clearInterval(interval);
			this.cancelSelection();
			this.stopAutoTranslate();
			this.resizes.disconnect();
		};
	}

	private updateHover(): void {
		const pointer = this.pointer;
		this.pointer = undefined;
		if (!pointer) return;
		const area = this.areas.findLast((candidate) =>
			contains(candidate.placement, pointer.x + window.scrollX, pointer.y + window.scrollY)
		);
		const element = area ? undefined : imageAt(pointer.x, pointer.y);
		const image = element ? this.imageFor(element) : undefined;
		if (image !== undefined && image !== this.hovered) image.measure();
		this.hovered = area ?? image;
	}

	private imageFor(element: HTMLImageElement): PageImage {
		const known = this.known.get(element);
		if (known && known.url === imageUrl(element)) return known;
		const image = new PageImage(element);
		this.known.set(element, image);
		return image;
	}

	private scheduleMeasure(): void {
		if (this.measuring) return;
		this.measuring = true;
		requestAnimationFrame(() => {
			this.measuring = false;
			this.measure();
		});
	}

	/** Follows layout changes, and forgets images that left the page or now show another URL. */
	private measure(): void {
		if (!this.running) return;
		const stale = this.images.filter(
			(image) => !image.element.isConnected || imageUrl(image.element) !== image.url
		);
		if (stale.length > 0) {
			for (const image of stale) {
				if (image.status.kind === 'working') this.host.cancel(image.status.jobId);
				this.resizes.unobserve(image.element);
			}
			this.images = this.images.filter((image) => !stale.includes(image));
			if (this.autoTranslate) this.observeImages();
		}
		for (const image of this.shown) image.measure();
	}

	async translate(image: PageImage, cache: CacheMode = 'read'): Promise<void> {
		if (!this.running) return;
		if (!this.images.includes(image)) {
			this.images = [...this.images, image];
			this.resizes.observe(image.element);
		}
		const jobId = crypto.randomUUID();
		image.status = { kind: 'working', jobId, progress: { kind: 'queued' } };
		image.showOriginal = false;
		let url: string;
		try {
			url = await transferableUrl(image.url);
		} catch (error) {
			if (image.isWorkingOn(jobId)) {
				image.status = {
					kind: 'failed',
					error: { code: 'image-unreadable', message: errorMessage(error) }
				};
			}
			return;
		}
		this.submit(image, jobId, url, cache);
	}

	/** Lets the user drag over an area of the tab to translate it. */
	async selectArea(): Promise<void> {
		if (!this.running || this.capturing || this.isSelecting) return;
		const capture = await this.openCapture();
		if (!capture) return;
		if (!this.running || this.isSelecting) {
			capture.stop();
			return;
		}
		this.selection = { kind: 'selecting', capture };
	}

	/** Translates the area the user dragged over. */
	finishSelection(rect: ViewportRect): void {
		if (this.selection.kind !== 'selecting') return;
		const { capture } = this.selection;
		this.selection = { kind: 'off' };
		const area = new PageArea(rect);
		this.areas = [...this.areas, area];
		void this.translateArea(area, capture);
	}

	/** Ends a selection, or hides why it could not start. */
	cancelSelection(): void {
		if (this.selection.kind === 'selecting') this.selection.capture.stop();
		this.selection = { kind: 'off' };
	}

	/**
	 * Translates the newest area again, for readers that show each page in the same place. Without
	 * an area, starts a selection.
	 */
	async repeatArea(): Promise<void> {
		const area = this.areas.at(-1);
		await (area ? this.translateAreaAgain(area) : this.selectArea());
	}

	/** Captures what the tab shows in `area` now and translates it. */
	async translateAreaAgain(area: PageArea): Promise<void> {
		if (!this.running || this.capturing || this.isSelecting) return;
		if (!visibleBox(area)) {
			this.selection = { kind: 'failed', message: SCROLL_AREA_INTO_VIEW };
			return;
		}
		this.selection = { kind: 'off' };
		const capture = await this.openCapture();
		if (!capture) return;
		if (!this.running || !this.areas.includes(area)) {
			capture.stop();
			return;
		}
		await this.translateArea(area, capture);
	}

	closeArea(area: PageArea): void {
		if (area.status.kind === 'working') this.host.cancel(area.status.jobId);
		this.areas = this.areas.filter((other) => other !== area);
		if (this.hovered === area) this.hovered = undefined;
	}

	/** Opens a capture of the tab; `undefined` when the user declined it or it failed. */
	private async openCapture(): Promise<TabCapture | undefined> {
		try {
			return await this.host.captureTab();
		} catch (error) {
			if (!(error instanceof DOMException && error.name === 'NotAllowedError')) {
				this.selection = { kind: 'failed', message: errorMessage(error) };
			}
			return undefined;
		}
	}

	/** Captures the part of `area` inside the viewport and translates it, replacing its last job. */
	private async translateArea(area: PageArea, capture: TabCapture): Promise<void> {
		const rect = visibleBox(area);
		if (!rect) {
			capture.stop();
			this.selection = { kind: 'failed', message: SCROLL_AREA_INTO_VIEW };
			return;
		}
		if (area.status.kind === 'working') this.host.cancel(area.status.jobId);
		const jobId = crypto.randomUUID();
		area.status = { kind: 'working', jobId, progress: { kind: 'queued' } };
		area.showOriginal = false;
		area.pin(rect);
		let url: string;
		this.capturing = true;
		try {
			await afterPaint();
			const frame = await capture.frame();
			try {
				url = await cropCapture(frame, rect);
			} finally {
				frame.close();
			}
		} catch (error) {
			if (area.isWorkingOn(jobId)) {
				area.status = { kind: 'failed', error: { code: 'failed', message: errorMessage(error) } };
			}
			return;
		} finally {
			capture.stop();
			this.capturing = false;
		}
		this.submit(area, jobId, url, 'off');
	}

	/** Sends `target`'s job to the host and follows its updates while `jobId` is its job. */
	private submit(target: Translation, jobId: string, imageUrl: string, cache: CacheMode): void {
		const isCurrent = () => this.running && target.isWorkingOn(jobId);
		if (!isCurrent()) return;
		this.host.translate(
			jobId,
			{
				imageUrl,
				pageUrl: location.href,
				targetLanguage: this.settings.targetLanguage,
				translator: this.settings.translator,
				localModel: this.settings.localModel,
				cache
			},
			(update) => {
				if (!isCurrent()) return;
				if (update.kind === 'progress') {
					target.status = { kind: 'working', jobId, progress: update.progress };
					return;
				}
				if (update.kind === 'failed') {
					target.status = { kind: 'failed', error: update.error };
					this.pumpAutoTranslate();
					return;
				}
				void decodePatches(update.result.patches).then((patches) => {
					if (isCurrent()) target.status = { kind: 'done', page: update.result.page, patches };
					this.pumpAutoTranslate();
				});
			}
		);
	}

	private startAutoTranslate(): void {
		document.addEventListener('load', this.onImageLoad, true);
		this.observeImages();
		this.mutations.observe(document.documentElement, { childList: true, subtree: true });
	}

	private stopAutoTranslate(): void {
		document.removeEventListener('load', this.onImageLoad, true);
		this.mutations.disconnect();
		this.intersections.disconnect();
		this.visible.clear();
	}

	private observeImages(): void {
		for (const element of document.images) this.intersections.observe(element);
	}

	private onIntersect(entries: IntersectionObserverEntry[]): void {
		for (const entry of entries) {
			if (!(entry.target instanceof HTMLImageElement)) continue;
			if (entry.isIntersecting) this.visible.add(entry.target);
			else this.visible.delete(entry.target);
		}
		this.pumpAutoTranslate();
	}

	/** Starts jobs for visible, untranslated pages in document order, a few at a time. */
	private pumpAutoTranslate(): void {
		if (!this.running || !this.autoTranslate) return;
		let working = this.images.filter((image) => image.status.kind === 'working').length;
		const candidates = [...this.visible].sort((a, b) =>
			a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
		);
		for (const element of candidates) {
			if (working >= AUTO_CONCURRENCY) return;
			if (!isMangaPage(element)) continue;
			const image = this.imageFor(element);
			if (image.status.kind !== 'idle') continue;
			working += 1;
			void this.translate(image);
		}
	}
}
