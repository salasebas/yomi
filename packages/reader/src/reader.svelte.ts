import { base64ToBytes } from './base64';
import { isTypingTarget, PEEK_KEY, type ReaderCommand } from './commands';
import type { ReaderHost, ReaderSettings } from './host';
import type { EncodedPatch } from './job';
import { imageUrl, isLoaded, isMangaPage, PageImage, type DecodedPatch } from './page-image.svelte';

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

function imageAt(
	x: number,
	y: number,
	accepts: (image: HTMLImageElement) => boolean
): HTMLImageElement | undefined {
	for (const element of document.elementsFromPoint(x, y)) {
		if (element instanceof HTMLImageElement && accepts(element)) return element;
	}
	return undefined;
}

/** Finds the page's manga images, translates them through its host, and tracks each one. */
export class Reader {
	/** Images with a translation, a job or an error, in the order they were started. */
	images = $state<PageImage[]>([]);
	hovered = $state<PageImage | undefined>();
	/** The peek key is held, so the hovered image shows its original. */
	peeking = $state(false);
	/** Every image of this page translates as it scrolls into view, whatever the settings say. */
	translatingPage = $state(false);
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
	private hovering = false;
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

	get shown(): PageImage[] {
		const hovered = this.hovered;
		return hovered && !this.images.includes(hovered) ? [...this.images, hovered] : this.images;
	}

	private get autoTranslate(): boolean {
		return this.settings.autoTranslate || this.translatingPage;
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
			this.pointer = { x: event.clientX, y: event.clientY };
			this.scheduleHover();
		};
		const onScroll = () => {
			this.scheduleMeasure();
			this.scheduleHover();
		};
		const onLeave = () => {
			this.pointer = undefined;
			this.hovered = undefined;
		};
		const onKeyDown = (event: KeyboardEvent) => {
			this.peeking =
				event.key === PEEK_KEY &&
				!event.altKey &&
				!event.ctrlKey &&
				!event.metaKey &&
				!isTypingTarget(event.target);
		};
		const onKeyUp = (event: KeyboardEvent) => {
			if (event.key === PEEK_KEY) this.peeking = false;
		};
		const onBlur = () => (this.peeking = false);
		window.addEventListener('pointermove', onPointerMove, { passive: true });
		window.addEventListener('keydown', onKeyDown, true);
		window.addEventListener('keyup', onKeyUp, true);
		window.addEventListener('blur', onBlur);
		document.documentElement.addEventListener('pointerleave', onLeave);
		window.addEventListener('scroll', onScroll, { capture: true, passive: true });
		window.addEventListener('resize', onScroll, { passive: true });
		const interval = setInterval(() => this.measure(), 1000);
		if (this.autoTranslate) this.startAutoTranslate();
		return () => {
			this.running = false;
			window.removeEventListener('pointermove', onPointerMove);
			window.removeEventListener('keydown', onKeyDown, true);
			window.removeEventListener('keyup', onKeyUp, true);
			window.removeEventListener('blur', onBlur);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			window.removeEventListener('scroll', onScroll, { capture: true });
			window.removeEventListener('resize', onScroll);
			clearInterval(interval);
			this.stopAutoTranslate();
			this.resizes.disconnect();
		};
	}

	/** The image drawn at a point of the viewport, of any size, such as where the user right-clicked. */
	imageAt(x: number, y: number): PageImage | undefined {
		const element = imageAt(x, y, isMangaPage) ?? imageAt(x, y, isLoaded);
		return element ? this.imageFor(element) : undefined;
	}

	run(command: ReaderCommand): void {
		switch (command) {
			case 'translate-image':
				if (this.hovered) this.showTranslation(this.hovered);
				return;
			case 'translate-page':
				this.translatePage();
				return;
			case 'toggle-originals':
				this.toggleOriginals();
				return;
			default: {
				const _exhaustive: never = command;
				return _exhaustive;
			}
		}
	}

	/** Shows the image's translation, translating it first when it has none. */
	showTranslation(image: PageImage): void {
		switch (image.status.kind) {
			case 'done':
				image.showOriginal = false;
				return;
			case 'working':
				return;
			case 'idle':
			case 'failed':
				void this.translate(image);
				return;
			default: {
				const _exhaustive: never = image.status;
				return _exhaustive;
			}
		}
	}

	showOriginal(image: PageImage): void {
		if (image.status.kind === 'done') image.showOriginal = true;
	}

	/** Translates every image of this page as it scrolls into view, until the page is left. */
	translatePage(): void {
		for (const image of this.images) image.showOriginal = false;
		if (this.autoTranslate) return;
		this.translatingPage = true;
		if (this.running) this.startAutoTranslate();
	}

	/** Shows every original while any translation shows, and every translation otherwise. */
	toggleOriginals(): void {
		const translated = this.images.filter((image) => image.status.kind === 'done');
		const showOriginal = translated.some((image) => !image.showOriginal);
		for (const image of translated) image.showOriginal = showOriginal;
	}

	private scheduleHover(): void {
		if (this.hovering) return;
		this.hovering = true;
		requestAnimationFrame(() => {
			this.hovering = false;
			this.updateHover();
		});
	}

	private updateHover(): void {
		const pointer = this.pointer;
		if (!pointer) return;
		const element = imageAt(
			pointer.x,
			pointer.y,
			(image) => isMangaPage(image) || this.images.some((known) => known.element === image)
		);
		const image = element ? this.imageFor(element) : undefined;
		if (image !== this.hovered) {
			image?.measure();
			this.hovered = image;
		}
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

	async translate(image: PageImage, force = false): Promise<void> {
		if (!this.running) return;
		if (!this.images.includes(image)) {
			this.images = [...this.images, image];
			this.resizes.observe(image.element);
		}
		const jobId = crypto.randomUUID();
		image.status = { kind: 'working', jobId, progress: { kind: 'queued' } };
		image.showOriginal = false;
		const isCurrent = () =>
			this.running && image.status.kind === 'working' && image.status.jobId === jobId;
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
				force
			},
			(update) => {
				if (!isCurrent()) return;
				if (update.kind === 'progress') {
					image.status = { kind: 'working', jobId, progress: update.progress };
					return;
				}
				if (update.kind === 'failed') {
					image.status = { kind: 'failed', error: update.error };
					this.pumpAutoTranslate();
					return;
				}
				void decodePatches(update.result.patches).then((patches) => {
					if (isCurrent()) image.status = { kind: 'done', page: update.result.page, patches };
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
