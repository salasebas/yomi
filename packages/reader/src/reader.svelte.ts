import { readingIndex, type Box, type PageRegion } from '@yomi/engine';
import { untrack } from 'svelte';
import { boxBetween, cropCapture, MIN_AREA_SIDE, type ViewportRect } from './area';
import { blobToDataUrl } from './base64';
import { isTypingTarget, PEEK_KEY, type ReaderCommand } from './commands';
import { decodePatches } from './drawing';
import { messageOf } from './error-message';
import type { ReaderHost, ReaderSettings, TabCapture } from './host';
import {
	isResultOf,
	type ComposeRequest,
	type EncodedBubble,
	type Job,
	type JobProgress,
	type PageSource,
	type ResultOf,
	type TranslatorKind,
	type TranslatePageJob
} from './job';
import type { FontUrl } from './lettering';
import { PageArea } from './page-area.svelte';
import {
	archiveEntryName,
	archiveName,
	saveFile,
	translatedFileName,
	zipFiles,
	type PageFile
} from './page-files';
import {
	drawingOf,
	isMangaPage,
	PageImage,
	pinnedCoversAt,
	placementOf,
	type DecodedPatch,
	type Rect,
	type Drawing
} from './page-image.svelte';
import { Bubble, TranslatedImage, type PendingEdit } from './translated-image.svelte';

/** A burst of edits, such as a color dragged across the picker, saves once. */
const SAVE_DELAY_MS = 300;

function documentOrder(a: Element, b: Element): number {
	return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

/** A `blob:` URL belongs to the page's origin, so a job that runs elsewhere gets its bytes instead. */
async function transferableUrl(url: string): Promise<string> {
	if (!url.startsWith('blob:')) return url;
	return blobToDataUrl(await (await fetch(url)).blob());
}

function withoutHash(url: string): string {
	return url.split('#', 1)[0] ?? url;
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

function contains(placement: Rect, x: number, y: number): boolean {
	return (
		x >= placement.left &&
		x < placement.left + placement.width &&
		y >= placement.top &&
		y < placement.top + placement.height
	);
}

/** Where the user is in selecting an area of the tab. */
type AreaSelection =
	| { readonly kind: 'off' }
	| { readonly kind: 'selecting'; readonly capture: TabCapture }
	| { readonly kind: 'failed'; readonly message: string };

function isShowing(image: PageImage, translation: TranslatedImage): boolean {
	return image.status.kind === 'done' && image.status.translation === translation;
}

function snapshot(image: PageImage, { lettering }: ReaderSettings): ComposeRequest {
	const status = image.status;
	if (status.kind !== 'done') throw new Error('The image is no longer translated.');
	const { page, bubbles, targetLanguage } = status.translation;
	return {
		imageUrl: image.url,
		page,
		patches: bubbles.flatMap((bubble) => bubble.encodedPatches),
		lettering,
		targetLanguage,
		scale: image.shownWidth / page.width
	};
}

/** What to do with the translation already saved for an image. */
type SavedPageUse = Exclude<TranslatePageJob['cache'], 'off'>;

type Request = (
	| { readonly image: PageImage; readonly cache: SavedPageUse }
	| { readonly image: PageArea; readonly crop: string }
) & {
	readonly pageUrl: string;
	readonly pageTitle: string;
};

function readingDistance(request: Request) {
	if ('crop' in request) return { request, band: -1, distance: 0 };
	const { visible } = placementOf(request.image.element);
	const top = visible.top - scrollY;
	const left = visible.left - scrollX;
	if (!visible.width || !visible.height || left >= innerWidth || left + visible.width <= 0)
		return { request, band: 3, distance: Math.abs(left) };
	if (top + visible.height <= 0) return { request, band: 2, distance: -top - visible.height };
	if (top >= innerHeight) return { request, band: 1, distance: top - innerHeight };
	return { request, band: 0, distance: top };
}

/** Tracks image and area translations and sends one job at a time to the host. */
export class Reader {
	/** Images with a translation, a job or an error, in the order they were started. */
	images = $state<PageImage[]>([]);
	areas = $state<PageArea[]>([]);
	hovered = $state<PageImage | PageArea | undefined>();
	selection = $state.raw<AreaSelection>({ kind: 'off' });
	/** The reader hides everything it draws while the tab is captured. */
	capturing = $state(false);

	/** Every translated image of the page is being saved into one ZIP. */
	savingAll = $state(false);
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
	/** Many sites replace the history entry to number the pages of a chapter; that is still one page. */
	private readonly onNavigate = ({ navigationType, from }: NavigationCurrentEntryChangeEvent) => {
		if (navigationType === 'replace') return;
		if (from.url && withoutHash(from.url) === withoutHash(location.href)) return;
		this.leavePage();
	};
	/** Also ends when the page goes to the back-forward cache, which keeps this reader alive. */
	private readonly leavePage = () => {
		if (!this.translatingPage) return;
		this.translatingPage = false;
		if (!this.autoTranslate) this.stopAutoTranslate();
	};
	private readonly unsaved = new Map<TranslatedImage, ReturnType<typeof setTimeout>>();
	private readonly saveNow = () => {
		for (const translation of this.unsaved.keys()) void this.save(translation);
	};
	private requests: Request[] = [];
	private jobInHost?: string;
	private running = false;
	private measuring = false;
	private hovering = false;
	private pointer?: { x: number; y: number };

	constructor(
		private readonly host: ReaderHost,
		settings: ReaderSettings
	) {
		this.settings = $state.raw(settings);
	}

	get fontUrl(): FontUrl {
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

	get isSelecting(): boolean {
		return this.selection.kind === 'selecting';
	}

	get hoveredImage(): PageImage | undefined {
		return this.hovered instanceof PageImage ? this.hovered : undefined;
	}

	openTermForm(
		node: HTMLElement,
		image: PageImage,
		translation: TranslatedImage,
		close: () => void
	): () => void {
		const page = untrack(() => translation.page);
		return this.host.openTermForm(node, page, (saved) => {
			close();
			if (saved && isShowing(image, translation)) this.translateAgain(image);
		});
	}

	get shown(): PageImage[] {
		const hovered = this.hoveredImage;
		return hovered && !this.images.includes(hovered) ? [...this.images, hovered] : this.images;
	}

	private get autoTranslate(): boolean {
		return this.settings.autoTranslate || this.translatingPage;
	}

	updateSettings(settings: ReaderSettings): void {
		const wasAuto = this.autoTranslate;
		const translatorChanged = this.settings.translator !== settings.translator;
		this.settings = settings;
		if (translatorChanged) {
			for (const image of [...this.images, ...this.areas]) {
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
				!isTypingTarget(event.composedPath()[0] ?? null);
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
		const navigation = 'navigation' in window ? window.navigation : undefined;
		navigation?.addEventListener('currententrychange', this.onNavigate);
		window.addEventListener('pagehide', this.leavePage);
		window.addEventListener('pagehide', this.saveNow);
		const interval = setInterval(() => this.measure(), 1000);
		this.sources.observe(document.documentElement, {
			subtree: true,
			attributes: true,
			attributeFilter: ['src', 'srcset']
		});
		if (this.autoTranslate) this.startAutoTranslate();
		return () => {
			this.running = false;
			this.cancelSelection();
			this.sources.disconnect();
			window.removeEventListener('pointermove', onPointerMove);
			window.removeEventListener('keydown', onKeyDown, true);
			window.removeEventListener('keyup', onKeyUp, true);
			window.removeEventListener('blur', onBlur);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			window.removeEventListener('scroll', onScroll, { capture: true });
			window.removeEventListener('resize', onScroll);
			navigation?.removeEventListener('currententrychange', this.onNavigate);
			window.removeEventListener('pagehide', this.leavePage);
			window.removeEventListener('pagehide', this.saveNow);
			clearInterval(interval);
			this.stopAutoTranslate();
			this.resizes.disconnect();
		};
	}

	run(command: ReaderCommand): void {
		switch (command) {
			case 'translate-image':
				this.updateHover();
				if (this.hoveredImage) this.showTranslation(this.hoveredImage);
				return;
			case 'select-area':
				void this.selectArea();
				return;
			case 'repeat-area':
				void this.repeatArea();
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
	private showTranslation(image: PageImage): void {
		switch (image.status.kind) {
			case 'done':
				image.showOriginal = false;
				return;
			case 'working':
				return;
			case 'idle':
			case 'failed':
				this.translate(image);
				return;
			default: {
				const _exhaustive: never = image.status;
				return _exhaustive;
			}
		}
	}

	/**
	 * Translates every image of this page as it scrolls into view, until the page is left. Images
	 * that failed get another try.
	 */
	translatePage(): void {
		for (const image of this.images) {
			image.showOriginal = false;
			if (image.status.kind === 'failed') image.status = { kind: 'idle' };
		}
		if (this.autoTranslate) {
			this.sendNext();
			return;
		}
		this.translatingPage = true;
		if (this.running) this.startAutoTranslate();
	}

	/** Shows every original while any translation shows, and every translation otherwise. */
	private toggleOriginals(): void {
		const translated = [...this.images, ...this.areas].filter(({ status }) => drawingOf(status));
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
		const area = this.areas.findLast((candidate) =>
			contains(candidate.placement.content, pointer.x + scrollX, pointer.y + scrollY)
		);
		if (area) {
			this.hovered = area;
			return;
		}
		const element = document
			.elementsFromPoint(pointer.x, pointer.y)
			.find((candidate): candidate is HTMLImageElement => {
				if (!(candidate instanceof HTMLImageElement)) return false;
				const known = this.known.get(candidate);
				return (known?.status.kind === 'done' && !known.isStale) || isMangaPage(candidate);
			});
		const covered = element && pinnedCoversAt(element, pointer.x, pointer.y).length > 0;
		const image = element && !covered ? this.imageFor(element) : undefined;
		if (image !== this.hovered) {
			image?.measure();
			this.hovered = image;
		}
	}

	/** Translates `element`, or translates it again when it already has a translation. */
	translateElement(element: HTMLImageElement): void {
		const image = this.imageFor(element);
		if (image.status.kind === 'done') this.translateAgain(image);
		else this.translate(image);
	}

	/**
	 * Translates a translated image again, once the user agrees to discard any edits. The page on
	 * screen can lack edits that are saved, such as those made in another tab or in the language the
	 * user just switched back to; the job then answers with the edited page.
	 */
	translateAgain(image: PageImage): void {
		if (image.status.kind === 'done' && image.status.translation.edited) {
			image.confirmingDiscard = true;
			return;
		}
		this.translate(image, 'refresh');
	}

	/**
	 * Translates an edited image again. The user saw only the edits on screen, so in another target
	 * language the edits saved in that language stay.
	 */
	discardEdits(image: PageImage): void {
		if (image.status.kind !== 'done') return;
		const { targetLanguage } = image.status.translation;
		this.translate(image, targetLanguage === this.settings.targetLanguage ? 'replace' : 'refresh');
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
			saveFile(await this.compose(snapshot(image, this.settings)), translatedFileName(image.url))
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
					.map((image) => snapshot(image, this.settings));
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
		if (this.hovered instanceof PageImage && this.hovered.isStale) this.hovered = undefined;
		const stale = this.images.filter((image) => image.isStale);
		if (stale.length > 0) {
			for (const image of stale) {
				if (image.status.kind === 'working' && image.status.jobId === this.jobInHost) {
					this.host.cancel(this.jobInHost);
					this.jobInHost = undefined;
				}
				if (this.known.get(image.element) === image) {
					this.known.delete(image.element);
					this.resizes.unobserve(image.element);
				}
			}
			this.images = this.images.filter((image) => !stale.includes(image));
			this.requests = this.requests.filter(
				(request) => request.image instanceof PageArea || !stale.includes(request.image)
			);
			if (this.autoTranslate) this.observeImages();
			this.sendNext();
		}
		for (const image of this.shown) image.measure();
	}

	/** Translates `image` once this reader's running job ends, before images farther from view. */
	translate(image: PageImage, cache: SavedPageUse = 'read'): void {
		if (!this.running) return;
		if (image.status.kind === 'working') return;
		this.markWaiting(image);
		this.requests.push({ image, cache, pageUrl: location.href, pageTitle: document.title });
		this.sendNext();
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
		this.cancelAreaJob(area);
		this.areas = this.areas.filter((other) => other !== area);
		if (this.hovered === area) this.hovered = undefined;
	}

	/** Opens a capture of the tab; `undefined` when the user declined it or it failed. */
	private async openCapture(): Promise<TabCapture | undefined> {
		try {
			return await this.host.captureTab();
		} catch (error) {
			if (!(error instanceof DOMException && error.name === 'NotAllowedError')) {
				this.selection = { kind: 'failed', message: messageOf(error) };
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
		this.cancelAreaJob(area);
		const jobId = this.markWaiting(area);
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
				area.status = { kind: 'failed', error: { code: 'failed', message: messageOf(error) } };
			}
			return;
		} finally {
			capture.stop();
			this.capturing = false;
		}
		if (!this.running || !area.isWorkingOn(jobId)) return;
		this.requests.push({
			image: area,
			crop: url,
			pageUrl: location.href,
			pageTitle: document.title
		});
		this.sendNext();
	}

	private cancelAreaJob(area: PageArea): void {
		if (area.status.kind !== 'working') return;
		this.requests = this.requests.filter((request) => request.image !== area);
		if (this.jobInHost === area.status.jobId) {
			this.host.cancel(this.jobInHost);
			this.jobInHost = undefined;
		}
		area.status = { kind: 'idle' };
		this.sendNext();
	}

	private markWaiting(image: PageImage | PageArea): string {
		if (image instanceof PageImage && !this.images.includes(image)) {
			this.images = [...this.images, image];
			this.resizes.observe(image.element);
		}
		const jobId = crypto.randomUUID();
		image.status = { kind: 'working', jobId, progress: { kind: 'queued' }, drawing: undefined };
		image.showOriginal = false;
		if (image instanceof PageImage) image.confirmingDiscard = false;
		return jobId;
	}

	private sendNext(): void {
		if (!this.running || this.jobInHost) return;
		this.requests = this.requests.filter(({ image }) => {
			if (image instanceof PageArea || !image.isStale) return true;
			image.status = { kind: 'idle' };
			return false;
		});
		const [next] = [...this.requests, ...this.untranslatedNearView()]
			.map(readingDistance)
			.sort((a, b) => a.band - b.band || a.distance - b.distance);
		if (!next) return;
		this.requests = this.requests.filter((request) => request !== next.request);
		void this.send(next.request);
	}

	private untranslatedNearView(): Request[] {
		if (!this.autoTranslate) return [];
		return [...this.visible].flatMap((element) => {
			if (!isMangaPage(element)) return [];
			const image = this.imageFor(element);
			return image.status.kind === 'idle'
				? [{ image, cache: 'read', pageUrl: location.href, pageTitle: document.title }]
				: [];
		});
	}

	private async send(request: Request): Promise<void> {
		const { image, pageUrl, pageTitle } = request;
		const jobId = image.status.kind === 'working' ? image.status.jobId : this.markWaiting(image);
		this.jobInHost = jobId;
		const { targetLanguage, bubblesOnly } = this.settings;
		let progress: JobProgress = { kind: 'queued' };
		let drawing: Drawing | undefined;
		const showWorking = () => {
			image.status = { kind: 'working', jobId, progress, drawing };
		};
		if (image instanceof PageImage && image.download.kind === 'failed')
			image.download = { kind: 'idle' };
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
				patches: ordered.flatMap(({ patches }) => patches),
				targetLanguage
			};
			showWorking();
		};
		const finish = () => {
			if (this.jobInHost !== jobId) return;
			this.jobInHost = undefined;
			this.sendNext();
		};
		let url: string;
		try {
			url = 'crop' in request ? request.crop : await transferableUrl(request.image.url);
		} catch (error) {
			image.status = {
				kind: 'failed',
				error: { code: 'image-unreadable', message: String(error) }
			};
			finish();
			return;
		}
		if (this.jobInHost !== jobId || !isCurrent()) {
			finish();
			return;
		}
		const source: PageSource = {
			imageUrl: url,
			pageUrl,
			pageTitle,
			targetLanguage,
			bubblesOnly
		};
		this.host.run(
			jobId,
			{
				kind: 'translate-page',
				...source,
				...this.translatorSettings(),
				resultLifetime: this.settings.resultLifetime,
				cache: 'crop' in request ? 'off' : request.cache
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
						finish();
						return;
					case 'done': {
						finish();
						const { result } = update;
						if (!isResultOf(result, 'translate-page')) {
							image.status = {
								kind: 'failed',
								error: { code: 'failed', message: `Unexpected ${result.kind} result` }
							};
							return;
						}
						void this.editable(source, result).then((translation) => {
							if (!isCurrent()) return;
							image.status = { kind: 'done', translation };
							if ('cache' in request && request.cache === 'refresh' && image instanceof PageImage)
								image.confirmingDiscard = translation.edited;
						});
						return;
					}
					default: {
						const _exhaustive: never = update;
						return _exhaustive;
					}
				}
			}
		);
	}

	private translatorSettings() {
		const { translator, localModel, notes } = this.settings;
		return { translator, localModel, notes };
	}

	private async editable(
		source: PageSource,
		{ page, patches, edited }: ResultOf<'translate-page'>
	): Promise<TranslatedImage> {
		const bubbles = await Promise.all(
			page.regions.map(async (region, index) => {
				const encoded = patches[index] ?? [];
				return new Bubble(region, await decodePatches(encoded), encoded);
			})
		);
		const translation = new TranslatedImage({
			source,
			width: page.width,
			height: page.height,
			bubbles,
			edited,
			onEdit: () => {
				clearTimeout(this.unsaved.get(translation));
				this.unsaved.set(
					translation,
					setTimeout(() => void this.save(translation), SAVE_DELAY_MS)
				);
			}
		});
		return translation;
	}

	private async save(translation: TranslatedImage): Promise<void> {
		clearTimeout(this.unsaved.get(translation));
		this.unsaved.delete(translation);
		try {
			await this.runJob({ kind: 'save-page', ...translation.source, page: translation.page });
		} catch (error) {
			translation.error = `Could not save your edits: ${messageOf(error)}`;
		}
	}

	/** Translates one bubble again, with the rest of the page as context. */
	async translateBubble(
		image: PageImage,
		translation: TranslatedImage,
		bubble: Bubble
	): Promise<void> {
		const { pageUrl, targetLanguage } = translation.source;
		const { regions } = translation.page;
		const replaced = bubble.region.translation;
		await this.edit(translation, { kind: 'translate-bubble', bubbleId: bubble.id }, async () => {
			const result = await this.runJob({
				kind: 'translate-bubble',
				pageUrl,
				targetLanguage,
				...this.translatorSettings(),
				texts: regions.map((region) => region.source),
				translations: regions.map((region) => region.translation),
				index: translation.bubbles.indexOf(bubble)
			});
			const retyped = bubble.region.translation !== replaced;
			if (isShowing(image, translation) && translation.bubbles.includes(bubble) && !retyped)
				translation.update(bubble, { translation: result.translation });
		});
	}

	/** Reads, translates and cleans `box`, in image pixels, as a new bubble. */
	async readArea(image: PageImage, translation: TranslatedImage, box: Box): Promise<void> {
		const { imageUrl, pageUrl, targetLanguage } = translation.source;
		await this.edit(translation, { kind: 'read-area', box }, async () => {
			const { region, patches } = await this.runJob({
				kind: 'read-area',
				imageUrl,
				pageUrl,
				targetLanguage,
				...this.translatorSettings(),
				box,
				regions: translation.page.regions
			});
			const bubble = new Bubble(region, await decodePatches(patches), patches);
			if (isShowing(image, translation))
				translation.insert(bubble, readingIndex(translation.page.regions, region));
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

	/** Runs a job whose progress nobody watches, and resolves with its result. */
	private runJob<Kind extends Job['kind']>(job: Job & { kind: Kind }): Promise<ResultOf<Kind>> {
		return new Promise((resolve, reject) => {
			this.host.run(crypto.randomUUID(), job, (update) => {
				if (update.kind === 'failed') reject(new Error(update.error.message));
				if (update.kind !== 'done') return;
				if (isResultOf(update.result, job.kind)) resolve(update.result);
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
		this.sendNext();
	}
}
