import { readingIndex, type Box } from '@yomi/engine';
import { base64ToBytes } from './base64';
import type { ReaderHost, ReaderSettings } from './host';
import { isResultOf, type EncodedPatch, type Job, type ResultOf } from './job';
import { imageUrl, isMangaPage, PageImage } from './page-image.svelte';
import {
	Bubble,
	TranslatedImage,
	type DecodedPatch,
	type PendingEdit
} from './translated-image.svelte';

/** Jobs a tab keeps in flight while translating a site automatically. */
const AUTO_CONCURRENCY = 2;
/** A burst of edits, such as a color dragged across the picker, saves once. */
const SAVE_DELAY_MS = 300;

async function decodePatches(patches: readonly EncodedPatch[]): Promise<DecodedPatch[]> {
	return Promise.all(
		patches.map(async (patch) => ({
			box: patch.box,
			bitmap: await createImageBitmap(new Blob([base64ToBytes(patch.png)], { type: 'image/png' }))
		}))
	);
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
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
		if (this.autoTranslate) this.startAutoTranslate();
		return () => {
			this.running = false;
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
		const targetLanguage = this.settings.targetLanguage;
		this.host.run(
			jobId,
			{
				kind: 'translate-page',
				imageUrl: url,
				pageUrl: location.href,
				targetLanguage,
				translator: this.settings.translator,
				localModel: this.settings.localModel,
				textRemoval: this.settings.textRemoval,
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
				const result = update.result;
				if (!isResultOf(result, 'translate-page')) {
					image.status = {
						kind: 'failed',
						error: { code: 'failed', message: `Unexpected ${result.kind} result` }
					};
					return;
				}
				void Promise.all(result.patches.map(decodePatches)).then((patches) => {
					if (isCurrent()) {
						const bubbles = result.page.regions.map(
							(region, index) => new Bubble(region, patches[index] ?? [])
						);
						image.status = {
							kind: 'done',
							translation: this.editable({
								jobUrl: url,
								targetLanguage,
								page: result.page,
								bubbles,
								edited: result.edited
							})
						};
					}
					this.pumpAutoTranslate();
				});
			}
		);
	}

	private editable(input: {
		jobUrl: string;
		targetLanguage: ReaderSettings['targetLanguage'];
		page: { width: number; height: number };
		bubbles: readonly Bubble[];
		edited: boolean;
	}): TranslatedImage {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const translation = new TranslatedImage({
			jobUrl: input.jobUrl,
			target: input.targetLanguage,
			width: input.page.width,
			height: input.page.height,
			bubbles: input.bubbles,
			edited: input.edited,
			onChange: () => {
				clearTimeout(timer);
				timer = setTimeout(() => void this.save(translation), SAVE_DELAY_MS);
			}
		});
		return translation;
	}

	private async save(translation: TranslatedImage): Promise<void> {
		try {
			await this.runJob({
				kind: 'save-page',
				imageUrl: translation.jobUrl,
				targetLanguage: translation.target,
				page: { ...translation.page, regions: [...translation.page.regions] }
			});
		} catch (error) {
			translation.error = `Could not save your edits: ${messageOf(error)}`;
		}
	}

	/** Translates one bubble again; the local model sees the rest of the page. */
	async translateBubble(translation: TranslatedImage, bubble: Bubble): Promise<void> {
		const regions = translation.page.regions;
		await this.edit(translation, { kind: 'translate-bubble', bubbleId: bubble.id }, async () => {
			const result = await this.runJob({
				kind: 'translate-bubble',
				...this.translatorChoice(translation),
				texts: regions.map((region) => region.source),
				translations: regions.map((region) => region.translation),
				index: translation.bubbles.indexOf(bubble)
			});
			if (translation.bubbles.includes(bubble))
				translation.update(bubble, { translation: result.translation });
		});
	}

	/** Reads, translates and cleans `box`, in image pixels, as a new bubble. */
	async readArea(image: PageImage, translation: TranslatedImage, box: Box): Promise<void> {
		await this.edit(translation, { kind: 'read-area', box }, async () => {
			const result = await this.runJob({
				kind: 'read-area',
				imageUrl: translation.jobUrl,
				...this.translatorChoice(translation),
				textRemoval: this.settings.textRemoval,
				box,
				regions: [...translation.page.regions]
			});
			const patches = await decodePatches(result.patches);
			if (image.status.kind === 'done' && image.status.translation === translation)
				translation.insert(
					new Bubble(result.region, patches),
					readingIndex(translation.page.regions, result.region)
				);
		});
	}

	private async edit(
		translation: TranslatedImage,
		pending: PendingEdit,
		run: () => Promise<void>
	): Promise<void> {
		if (translation.pending) return;
		translation.pending = pending;
		translation.error = undefined;
		try {
			await run();
		} catch (error) {
			translation.error = messageOf(error);
		} finally {
			translation.pending = undefined;
		}
	}

	/** The current translator, into the language `translation` was translated into. */
	private translatorChoice(translation: TranslatedImage) {
		return {
			pageUrl: location.href,
			targetLanguage: translation.target,
			translator: this.settings.translator,
			localModel: this.settings.localModel
		};
	}

	/** Runs a job that reports no progress, and resolves with its result. */
	private runJob<Kind extends Job['kind']>(job: Job & { kind: Kind }): Promise<ResultOf<Kind>> {
		return new Promise((resolve, reject) => {
			this.host.run(crypto.randomUUID(), job, (update) => {
				if (update.kind === 'progress') return;
				if (update.kind === 'failed') reject(new Error(update.error.message));
				else if (isResultOf(update.result, job.kind)) resolve(update.result);
				else reject(new Error(`Unexpected ${update.result.kind} result`));
			});
		});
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
