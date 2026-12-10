import type { PageRegion } from '@yomi/engine';
import { base64ToBytes } from './base64';
import type { ReaderHost, ReaderSettings } from './host';
import type { EncodedBubble, EncodedPatch, JobProgress } from './job';
import { isMangaPage, PageImage, type DecodedPatch, type Drawing } from './page-image.svelte';

/** Jobs a tab keeps in flight while it translates on its own, as the reader scrolls or reads ahead. */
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

/** Finds the page's manga images, translates them through its host, and tracks each one. */
export class Reader {
	/** Images with a translation, a job or an error, in the order they were started. */
	images = $state<PageImage[]>([]);
	hovered = $state<PageImage | undefined>();
	settings: ReaderSettings;

	private readonly known = new WeakMap<HTMLImageElement, PageImage>();
	private readonly resizes = new ResizeObserver(() => this.scheduleMeasure());
	private readonly visible = new Set<HTMLImageElement>();
	/** Pages to translate in this order, ahead of the reader, as the app that shows them asked. */
	private ahead: readonly HTMLImageElement[] = [];
	/** Images whose job `translateAhead` started, which a later call cancels when it drops them. */
	private readonly aheadJobs = new Set<PageImage>();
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
		if (event.target instanceof HTMLImageElement) this.pump();
	};
	private running = false;
	private measuring = false;
	private pointer?: { x: number; y: number };

	/**
	 * @param pageUrl The address of the page being read, which names its series and chapter for the
	 *   local model.
	 */
	constructor(
		private readonly host: ReaderHost,
		settings: ReaderSettings,
		private readonly pageUrl: () => string
	) {
		this.settings = $state(settings);
	}

	get fontUrl(): string {
		return this.host.fontUrl;
	}

	openSettings(): void {
		this.host.openSettings();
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

	/** Shows the originals of the translated `elements` when any shows its translation, otherwise their translations. */
	toggleOriginal(...elements: HTMLImageElement[]): void {
		const translated = elements.flatMap((element) => {
			const image = this.known.get(element);
			return image?.status.kind === 'done' ? [image] : [];
		});
		const showOriginal = translated.some((image) => !image.showOriginal);
		for (const image of translated) image.showOriginal = showOriginal;
	}

	/**
	 * Translates `elements` in this order, a few at a time, whether or not they are on screen, and
	 * cancels the jobs of a previous call that are not in the new list. An app that shows pages
	 * itself, such as a volume reader, passes the pages shown and the next ones.
	 */
	translateAhead(elements: readonly HTMLImageElement[]): void {
		this.ahead = elements;
		for (const image of this.aheadJobs) {
			if (elements.includes(image.element)) continue;
			this.aheadJobs.delete(image);
			if (image.status.kind !== 'working') continue;
			this.host.cancel(image.status.jobId);
			image.status = { kind: 'idle' };
		}
		this.pump();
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
				this.aheadJobs.delete(image);
				this.resizes.unobserve(image.element);
			}
			this.images = this.images.filter((image) => !stale.includes(image));
			if (this.autoTranslate) this.observeImages();
		}
		for (const image of this.shown) image.measure();
	}

	async translate(image: PageImage, force = false): Promise<void> {
		if (!this.running) return;
		this.aheadJobs.delete(image);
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
				pageUrl: this.pageUrl(),
				targetLanguage: this.settings.targetLanguage,
				translator: this.settings.translator,
				localModel: this.settings.localModel,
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
						image.status = { kind: 'failed', error: update.error };
						this.pump();
						return;
					case 'done':
						void decodePatches(update.result.patches).then((patches) => {
							if (isCurrent()) image.status = { kind: 'done', page: update.result.page, patches };
							this.pump();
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
		this.pump();
	}

	/** Visible manga pages in document order while the site translates as it scrolls. */
	private visiblePages(): HTMLImageElement[] {
		if (!this.autoTranslate) return [];
		return [...this.visible]
			.filter((element) => isMangaPage(element))
			.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
	}

	/** Starts jobs for untranslated pages, visible ones first and then those to read ahead, a few at a time. */
	private pump(): void {
		if (!this.running) return;
		let working = this.images.filter((image) => image.status.kind === 'working').length;
		for (const element of [...this.visiblePages(), ...this.ahead]) {
			if (working >= AUTO_CONCURRENCY) return;
			const image = this.imageFor(element);
			if (image.status.kind !== 'idle') continue;
			working += 1;
			void this.translate(image);
			if (this.ahead.includes(element)) this.aheadJobs.add(image);
		}
	}
}
