import type { PageRegion } from '@yomi/engine';
import { base64ToBytes } from './base64';
import type { ReaderHost, ReaderSettings } from './host';
import type {
	ChapterProgress,
	ChapterResult,
	EncodedBubble,
	EncodedPatch,
	JobError,
	JobProgress,
	TranslatorKind
} from './job';
import {
	imageUrl,
	isMangaPage,
	PageImage,
	type DecodedPatch,
	type Drawing
} from './page-image.svelte';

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
	const blob = await (await fetch(url)).blob();
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () =>
			typeof reader.result === 'string'
				? resolve(reader.result)
				: reject(new Error('Unreadable image'));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}

function imageAt(x: number, y: number): HTMLImageElement | undefined {
	for (const element of document.elementsFromPoint(x, y)) {
		if (element instanceof HTMLImageElement && isMangaPage(element)) return element;
	}
	return undefined;
}

export type ChapterStatus =
	| { readonly kind: 'idle' }
	| { readonly kind: 'working'; readonly jobId: string; readonly progress: ChapterProgress }
	| { readonly kind: 'done'; readonly result: ChapterResult }
	| { readonly kind: 'failed'; readonly error: JobError };

/** Finds the page's manga images, translates them through its host, and tracks each one. */
export class Reader {
	/** Images with a translation, a job or an error, in the order they were started. */
	images = $state<PageImage[]>([]);
	/** The preparation of this page's chapter, from `prepareChapter` until the reader closes it. */
	chapter = $state<ChapterStatus>({ kind: 'idle' });
	hovered = $state<PageImage | undefined>();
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
	/** Hides a translation in the same task its image's `src` changes, before the new picture paints. */
	private readonly sources = new MutationObserver((records) => {
		const shown = this.shown;
		if (records.some((record) => shown.some((image) => image.element === record.target))) {
			this.measure();
		}
	});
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

	get translators(): readonly TranslatorKind[] {
		return this.host.translators;
	}

	/** Saves the translator the user picked and shows its setup. */
	chooseTranslator(translator: TranslatorKind): void {
		this.host.chooseTranslator(translator);
	}

	get shown(): PageImage[] {
		const hovered = this.hovered;
		return hovered && !this.images.includes(hovered) ? [...this.images, hovered] : this.images;
	}

	private get autoTranslate(): boolean {
		return this.settings.autoTranslate;
	}

	updateSettings(settings: ReaderSettings): void {
		const wasAuto = this.autoTranslate;
		const translatorChanged = this.settings.translator !== settings.translator;
		this.settings = settings;
		if (translatorChanged) {
			for (const image of this.images) {
				if (
					image.status.kind === 'failed' &&
					image.status.error.code === 'chrome-translator-unsupported'
				) {
					image.status = { kind: 'idle' };
				}
			}
			this.pumpAutoTranslate();
		}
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
		this.sources.observe(document.documentElement, {
			subtree: true,
			attributes: true,
			attributeFilter: ['src', 'srcset']
		});
		if (this.autoTranslate) this.startAutoTranslate();
		return () => {
			this.running = false;
			this.sources.disconnect();
			window.removeEventListener('pointermove', onPointerMove);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			window.removeEventListener('scroll', onScroll, { capture: true });
			window.removeEventListener('resize', onScroll);
			clearInterval(interval);
			this.stopAutoTranslate();
			this.resizes.disconnect();
		};
	}

	private updateHover(): void {
		const pointer = this.pointer;
		this.pointer = undefined;
		if (!pointer) return;
		const element = imageAt(pointer.x, pointer.y);
		const image = element ? this.imageFor(element) : undefined;
		if (image !== this.hovered) {
			image?.measure();
			this.hovered = image;
		}
	}

	/** Translates `element`, or translates it again when it already has a translation. */
	translateElement(element: HTMLImageElement): void {
		const image = this.imageFor(element);
		if (image.status.kind === 'working') return;
		void this.translate(image, image.status.kind === 'done');
	}

	toggleOriginal(element: HTMLImageElement): void {
		const image = this.known.get(element);
		if (image?.status.kind === 'done') image.showOriginal = !image.showOriginal;
	}

	private imageFor(element: HTMLImageElement): PageImage {
		const known = this.known.get(element);
		if (known && !known.isStale) return known;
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
		if (this.hovered?.isStale) this.hovered = undefined;
		const stale = this.images.filter((image) => image.isStale);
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

	async translate(image: PageImage, force = false): Promise<void> {
		if (!this.running) return;
		if (!this.images.includes(image)) {
			this.images = [...this.images, image];
			this.resizes.observe(image.element);
		}
		const jobId = crypto.randomUUID();
		let progress: JobProgress = { kind: 'queued' };
		let drawing: Drawing | undefined;
		const showWorking = () => {
			image.status = { kind: 'working', jobId, progress, drawing };
		};
		showWorking();
		image.showOriginal = false;
		const isCurrent = () =>
			this.running && image.status.kind === 'working' && image.status.jobId === jobId;
		const bubbles = new Map<number, { region: PageRegion; patches: DecodedPatch[] }>();
		let bubblesDrawn = Promise.resolve();
		const drawBubble = async (bubble: EncodedBubble) => {
			const patches = await decodePatches(bubble.patches);
			if (!isCurrent()) return;
			bubbles.set(bubble.index, { region: bubble.region, patches });
			const ordered = [...bubbles].sort(([a], [b]) => a - b).map(([, drawn]) => drawn);
			drawing = {
				page: {
					width: bubble.width,
					height: bubble.height,
					regions: ordered.map(({ region }) => region)
				},
				patches: ordered.flatMap(({ patches }) => patches)
			};
			showWorking();
		};
		let url: string;
		try {
			url = await transferableUrl(image.url);
		} catch (error) {
			image.status = {
				kind: 'failed',
				error: { code: 'image-unreadable', message: String(error) }
			};
			return;
		}
		if (!isCurrent()) return;
		this.host.translate(
			jobId,
			{
				imageUrl: url,
				pageUrl: location.href,
				targetLanguage: this.settings.targetLanguage,
				translator: this.settings.translator,
				localModel: this.settings.localModel,
				bubblesOnly: this.settings.bubblesOnly,
				force
			},
			(update) => {
				if (!isCurrent()) return;
				switch (update.kind) {
					case 'progress':
						progress = update.progress;
						showWorking();
						return;
					case 'bubble':
						bubblesDrawn = bubblesDrawn.then(() => drawBubble(update.bubble));
						return;
					case 'failed':
						image.status =
							update.error.code === 'chrome-translator-unsupported' &&
							this.settings.translator !== 'chrome'
								? { kind: 'idle' }
								: { kind: 'failed', error: update.error };
						this.pumpAutoTranslate();
						return;
					case 'done':
						void decodePatches(update.result.patches).then((patches) => {
							if (isCurrent()) image.status = { kind: 'done', page: update.result.page, patches };
							this.pumpAutoTranslate();
						});
						return;
					default: {
						const _exhaustive: never = update;
						return _exhaustive;
					}
				}
			}
		);
	}

	/**
	 * Has the local model read the manga pages loaded on this page, in document order, and take
	 * notes on the chapter that every later translation of it uses.
	 */
	async prepareChapter(): Promise<void> {
		if (!this.running || this.chapter.kind === 'working') return;
		const jobId = crypto.randomUUID();
		this.chapter = { kind: 'working', jobId, progress: { kind: 'queued' } };
		const isCurrent = () =>
			this.running && this.chapter.kind === 'working' && this.chapter.jobId === jobId;
		const pageUrl = location.href;
		const urls = [...new Set([...document.images].filter(isMangaPage).map(imageUrl))];
		if (urls.length === 0) {
			this.chapter = {
				kind: 'failed',
				error: {
					code: 'image-unreadable',
					message:
						'Yomi found no manga pages here. Scroll through the chapter so its pages load, then try again.'
				}
			};
			return;
		}
		const imageUrls = await Promise.all(urls.map((url) => transferableUrl(url).catch(() => url)));
		if (!isCurrent()) return;
		this.host.prepareChapter(
			jobId,
			{
				pageUrl,
				imageUrls,
				bubblesOnly: this.settings.bubblesOnly,
				targetLanguage: this.settings.targetLanguage,
				localModel: this.settings.localModel
			},
			(update) => {
				if (!isCurrent()) return;
				switch (update.kind) {
					case 'progress':
						this.chapter = { kind: 'working', jobId, progress: update.progress };
						return;
					case 'done':
						this.chapter = { kind: 'done', result: update.result };
						return;
					case 'failed':
						this.chapter = { kind: 'failed', error: update.error };
						return;
					default: {
						const _exhaustive: never = update;
						return _exhaustive;
					}
				}
			}
		);
	}

	/** Stops a chapter preparation that is running, or hides how the last one ended. */
	closeChapter(): void {
		if (this.chapter.kind === 'working') this.host.cancel(this.chapter.jobId);
		this.chapter = { kind: 'idle' };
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
