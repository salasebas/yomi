import type { PageRegion } from '@yomi/engine';
import { decodePatches } from './drawing';
import type { ReaderHost, ReaderSettings } from './host';
import { isFinal, type ComposeRequest, type EncodedBubble, type JobProgress, type TranslatorKind } from './job';
import {
	archiveEntryName,
	archiveName,
	saveFile,
	translatedFileName,
	zipFiles,
	type PageFile
} from './page-files';
import { isMangaPage, PageImage, type DecodedPatch, type Drawing } from './page-image.svelte';

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function documentOrder(a: Element, b: Element): number {
	return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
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

function snapshot(image: PageImage): ComposeRequest {
	const status = image.status;
	if (status.kind !== 'done') throw new Error('The image is no longer translated.');
	return { imageUrl: image.url, page: status.page, patches: status.encodedPatches };
}

/** An image to translate, and whether to ignore its cached result. */
interface Request {
	readonly image: PageImage;
	readonly force: boolean;
}

/**
 * How soon the user reaches an image: on screen first, then below the viewport, then above it, the
 * nearest first. Manga sites scroll down, so the page below is the one read next.
 */
function readingDistance(element: HTMLImageElement): readonly [band: number, distance: number] {
	const { top, bottom } = element.getBoundingClientRect();
	if (bottom <= 0) return [2, -bottom];
	if (top >= innerHeight) return [1, top - innerHeight];
	return [0, top];
}

function byReadingDistance(a: Request, b: Request): number {
	const [bandA, distanceA] = readingDistance(a.image.element);
	const [bandB, distanceB] = readingDistance(b.image.element);
	return bandA - bandB || distanceA - distanceB;
}

/** Finds the page's manga images, translates them through its host, and tracks each one. */
export class Reader {
	/** Images with a translation, a job or an error, in the order they were started. */
	images = $state<PageImage[]>([]);
	hovered = $state<PageImage | undefined>();
	/** Every translated image of the page is being saved into one ZIP. */
	savingAll = $state(false);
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
		if (event.target instanceof HTMLImageElement) this.sendNext();
	};
	/** Images the user asked to translate that wait for their turn. */
	private requests: Request[] = [];
	/**
	 * The job this reader has in its host. The reader sends one job at a time and picks the next one
	 * when it ends, so a page that scrolled away never holds up the page on screen.
	 */
	private sent?: string;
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
			this.sendNext();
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
		const element = document
			.elementsFromPoint(pointer.x, pointer.y)
			.find((candidate): candidate is HTMLImageElement => {
				if (!(candidate instanceof HTMLImageElement)) return false;
				const known = this.known.get(candidate);
				return (known?.status.kind === 'done' && !known.isStale) || isMangaPage(candidate);
			});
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
		this.translate(image, image.status.kind === 'done');
	}

	toggleOriginal(element: HTMLImageElement): void {
		const image = this.known.get(element);
		if (image?.status.kind === 'done') image.showOriginal = !image.showOriginal;
	}

	downloadElement(element: HTMLImageElement): void {
		const image = this.known.get(element);
		if (image && !image.isStale) void this.download(image);
	}

	downloadAllFrom(element: HTMLImageElement): void {
		const image = this.known.get(element);
		if (image && !image.isStale) void this.downloadAll(image);
	}

	/** Saves the translated image at its full resolution, drawn as the overlay draws it. */
	download(image: PageImage): Promise<void> {
		return this.saveShowingOn(image, async () =>
			saveFile(await this.compose(snapshot(image)), translatedFileName(image.url))
		);
	}

	/**
	 * Saves every translated image of the page, in reading order, as one ZIP. `origin`, the
	 * translated image the user asked from, shows the progress and any failure.
	 */
	async downloadAll(origin: PageImage): Promise<void> {
		if (this.savingAll || origin.status.kind !== 'done') return;
		this.savingAll = true;
		try {
			await this.saveShowingOn(origin, async () => {
				const translated = this.images
					.filter((image) => image.status.kind === 'done' && !image.isStale)
					.sort((a, b) => documentOrder(a.element, b.element))
					.map(snapshot);
				const files: PageFile[] = [];
				for (const [index, image] of translated.entries()) {
					try {
						files.push({
							name: archiveEntryName(index, translated.length, image.imageUrl),
							blob: await this.compose(image)
						});
					} catch (error) {
						throw new Error(`Page ${index + 1} could not be drawn: ${messageOf(error)}`);
					}
				}
				saveFile(await zipFiles(files), archiveName(document.title, location.hostname));
			});
		} finally {
			this.savingAll = false;
		}
	}

	private async saveShowingOn(image: PageImage, save: () => Promise<void>): Promise<void> {
		if (image.download.kind === 'saving') return;
		image.download = { kind: 'saving' };
		try {
			await save();
			image.download = { kind: 'idle' };
		} catch (error) {
			image.download = { kind: 'failed', message: messageOf(error) };
		}
	}

	/** Draws the image where jobs run, which can read its pixels. */
	private async compose(request: ComposeRequest): Promise<Blob> {
		return this.host.compose({ ...request, imageUrl: await transferableUrl(request.imageUrl) });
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
				if (image.status.kind === 'working' && image.status.jobId === this.sent) {
					this.host.cancel(this.sent);
					this.sent = undefined;
				}
				this.resizes.unobserve(image.element);
			}
			this.images = this.images.filter((image) => !stale.includes(image));
			this.requests = this.requests.filter((request) => !stale.includes(request.image));
			if (this.autoTranslate) this.observeImages();
			this.sendNext();
		}
		for (const image of this.shown) image.measure();
	}

	/** Translates `image` once this reader's running job ends, before images farther from view. */
	translate(image: PageImage, force = false): void {
		if (!this.running) return;
		this.markWaiting(image);
		this.requests.push({ image, force });
		this.sendNext();
	}

	/** Shows `image` as waiting for a new job, and returns that job's id. */
	private markWaiting(image: PageImage): string {
		if (!this.images.includes(image)) {
			this.images = [...this.images, image];
			this.resizes.observe(image.element);
		}
		const jobId = crypto.randomUUID();
		image.status = { kind: 'working', jobId, progress: { kind: 'queued' }, drawing: undefined };
		image.showOriginal = false;
		return jobId;
	}

	/** Sends the request nearest the user's view, unless this reader's last job still runs. */
	private sendNext(): void {
		if (!this.running || this.sent) return;
		const [next] = [...this.requests, ...this.untranslatedNearView()].sort(byReadingDistance);
		if (!next) return;
		this.requests = this.requests.filter((request) => request !== next);
		void this.send(next);
	}

	/** On a site that translates as the user scrolls, the untranslated pages near the viewport. */
	private untranslatedNearView(): Request[] {
		if (!this.autoTranslate) return [];
		return [...this.visible].flatMap((element) => {
			if (!isMangaPage(element)) return [];
			const image = this.imageFor(element);
			return image.status.kind === 'idle' ? [{ image, force: false }] : [];
		});
	}

	private async send({ image, force }: Request): Promise<void> {
		const jobId = this.markWaiting(image);
		this.sent = jobId;
		let progress: JobProgress = { kind: 'queued' };
		let drawing: Drawing | undefined;
		const showWorking = () => {
			image.status = { kind: 'working', jobId, progress, drawing };
		};
		if (image.download.kind === 'failed') image.download = { kind: 'idle' };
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
		const finish = () => {
			if (this.sent !== jobId) return;
			this.sent = undefined;
			this.sendNext();
		};
		let url: string;
		try {
			url = await transferableUrl(image.url);
		} catch (error) {
			image.status = {
				kind: 'failed',
				error: { code: 'image-unreadable', message: String(error) }
			};
			finish();
			return;
		}
		if (this.sent !== jobId || !isCurrent()) {
			finish();
			return;
		}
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
				if (isFinal(update)) finish();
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
						this.sendNext();
						return;
					case 'done':
						void decodePatches(update.result.patches).then((patches) => {
							if (isCurrent()) {
								image.status = {
									kind: 'done',
									page: update.result.page,
									patches,
									encodedPatches: update.result.patches
								};
							}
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
		this.sendNext();
	}
}
