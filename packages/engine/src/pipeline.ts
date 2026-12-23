import { Detector } from './detection/detector';
import { buildRegions, type TextRegion } from './detection/regions';
import { clampToImage, type Box } from './geometry';
import { readPixels, type PixelSource } from './image';
import { Inpainter } from './inpainting/inpainter';
import { removeLetters, type Patch } from './inpainting/remove';
import { TextSegmenter } from './inpainting/text-segmenter';
import { detectExecutionProvider } from './gpu';
import { DETECTOR, INPAINTER, mangaOcr, pageModels, TEXT_SEGMENTER } from './models';
import { MangaOcr } from './ocr/manga-ocr';
import type { Lettering } from './rendering/lettering';
import {
	JointDownload,
	type DownloadProgress,
	type ModelDefinition,
	type ProgressListener
} from './storage/model-store';
import type { TranslationListener } from './translation/page-prompt';

/** A region with its text. `lettering` is set once the user places or styles it by hand. */
export type PageRegion = TextRegion & {
	readonly source: string;
	readonly translation: string;
	readonly lettering?: Lettering;
};

export interface TranslatedPage {
	readonly width: number;
	readonly height: number;
	readonly regions: readonly PageRegion[];
}

export type PipelineStage = 'detect' | 'read' | 'translate';

export type PipelineEvent =
	/**
	 * The download a stage waits on. While the models every page needs download together, this is
	 * their progress summed, so it only climbs from one stage to the next.
	 */
	| { readonly kind: 'download'; readonly progress: DownloadProgress }
	| { readonly kind: 'stage'; readonly stage: PipelineStage };

export type PipelineListener = (event: PipelineEvent) => void;

/**
 * Translates the texts of one page, in reading order, returning one translation per text. A
 * translator that writes the texts one after another reports each to `onTranslation` as it goes.
 */
export type PageTranslate = (
	texts: readonly string[],
	onTranslation: TranslationListener
) => Promise<readonly string[]>;

/** Translates text `index` of a page, given every text of the page and its current translation. */
export type BubbleTranslate = (input: {
	readonly texts: readonly string[];
	readonly translations: readonly string[];
	readonly index: number;
}) => Promise<string>;

/** A translator set up for one page: the whole page, or one of its texts again. */
export interface TextTranslator {
	readonly page: PageTranslate;
	readonly bubble: BubbleTranslate;
}

/** A region whose translation is known and whose source text is removed, ready to draw. */
export interface TranslatedBubble {
	/** The region's place in reading order. */
	readonly index: number;
	readonly region: PageRegion;
	readonly patches: readonly Patch[];
}

/** Loads each model the first time a stage needs it and keeps it for the next pages. */
export class PipelineModels {
	private detector?: Promise<Detector>;
	private ocr?: Promise<MangaOcr>;
	private inpainter?: Promise<Inpainter>;
	private textSegmenter?: Promise<TextSegmenter>;
	private pageDownloadsStarted?: Promise<void>;
	private pageDownload?: JointDownload;

	/**
	 * Starts downloading every model a page with text needs, all at once, so they arrive while the
	 * detector loads and runs, and resolves once they have started. Each stage joins its model's
	 * download when it loads the model, and reports the progress of all of them from there. When a
	 * download fails here, the stage that needs the model starts it again and reports the error if
	 * it fails again.
	 */
	startPageDownloads(): Promise<void> {
		this.pageDownloadsStarted ??= detectExecutionProvider()
			.then((provider) => JointDownload.start(pageModels(provider)))
			.then((download) => {
				this.pageDownload = download;
				void download.finished.then(
					() => {
						this.pageDownload = undefined;
					},
					() => {
						this.pageDownload = undefined;
						this.pageDownloadsStarted = undefined;
					}
				);
			})
			.catch(() => {
				this.pageDownloadsStarted = undefined;
			});
		return this.pageDownloadsStarted;
	}

	private reportDownload(model: ModelDefinition, onEvent: PipelineListener): ProgressListener {
		return (progress) => {
			const page = this.pageDownload;
			onEvent({
				kind: 'download',
				progress: page?.includes(model.id) ? page.progress() : progress
			});
		};
	}

	getDetector(onEvent: PipelineListener): Promise<Detector> {
		this.detector ??= Detector.load(this.reportDownload(DETECTOR, onEvent));
		this.detector.catch(() => (this.detector = undefined));
		return this.detector;
	}

	getOcr(onEvent: PipelineListener): Promise<MangaOcr> {
		this.ocr ??= detectExecutionProvider().then((provider) =>
			MangaOcr.load(provider, this.reportDownload(mangaOcr(provider), onEvent))
		);
		this.ocr.catch(() => (this.ocr = undefined));
		return this.ocr;
	}

	getInpainter(onEvent: PipelineListener): Promise<Inpainter> {
		this.inpainter ??= detectExecutionProvider().then((provider) =>
			Inpainter.load(provider, this.reportDownload(INPAINTER, onEvent))
		);
		this.inpainter.catch(() => (this.inpainter = undefined));
		return this.inpainter;
	}

	getTextSegmenter(onEvent: PipelineListener): Promise<TextSegmenter> {
		this.textSegmenter ??= detectExecutionProvider().then((provider) =>
			TextSegmenter.load(provider, this.reportDownload(TEXT_SEGMENTER, onEvent))
		);
		this.textSegmenter.catch(() => (this.textSegmenter = undefined));
		return this.textSegmenter;
	}
}

/** Records each stage as a User Timing measure named `yomi:<stage>`, visible in DevTools. */
async function timed<T>(stage: string, run: () => Promise<T>): Promise<T> {
	const start = performance.now();
	try {
		return await run();
	} finally {
		performance.measure(`yomi:${stage}`, { start });
	}
}

export interface ReadPage {
	readonly width: number;
	readonly height: number;
	readonly regions: readonly (TextRegion & { readonly source: string })[];
}

/**
 * Steps 1 to 3: finds the text regions and reads them in reading order. With `bubblesOnly`, it
 * keeps only the regions inside a speech bubble, so sound effects and other text outside bubbles
 * stay as drawn.
 */
export async function readPage(input: {
	image: PixelSource;
	models: PipelineModels;
	onEvent: PipelineListener;
	bubblesOnly: boolean;
}): Promise<ReadPage> {
	const { image, models, onEvent, bubblesOnly } = input;
	const detector = await models.getDetector(onEvent);
	onEvent({ kind: 'stage', stage: 'detect' });
	const regions = buildRegions(await timed('detect', () => detector.detect(image))).filter(
		(region) => !bubblesOnly || region.kind === 'bubble'
	);
	const ocr = await models.getOcr(onEvent);
	onEvent({ kind: 'stage', stage: 'read' });
	const texts = await timed('read', () =>
		ocr.read(
			image,
			regions.flatMap((region) => region.texts)
		)
	);
	let next = 0;
	const read = regions.flatMap((region) => {
		const source = region.texts.map(() => texts[next++] ?? '').join('');
		return source ? [{ ...region, source }] : [];
	});
	return { width: image.width, height: image.height, regions: read };
}

/**
 * Step 5: removes the source text of every region and returns the patches of each, in the order of
 * `regions`. `onRegion` gets the patches of each region as soon as its text is removed.
 */
export async function cleanPage(input: {
	image: PixelSource;
	regions: readonly TextRegion[];
	models: PipelineModels;
	onEvent: PipelineListener;
	onRegion?: (index: number, patches: readonly Patch[]) => void;
}): Promise<Patch[][]> {
	const { image, regions, models, onEvent, onRegion } = input;
	return timed('clean', async () => {
		if (regions.every((region) => region.texts.length === 0)) return regions.map(() => []);
		const pixels = readPixels(image, { x1: 0, y1: 0, x2: image.width, y2: image.height });
		const inpainter = () => models.getInpainter(onEvent);
		const text = await (await models.getTextSegmenter(onEvent)).segment(image);
		const patches: Patch[][] = [];
		for (const [index, region] of regions.entries()) {
			const cleaned: Patch[] = [];
			for (const box of region.texts)
				cleaned.push(await removeLetters(pixels, box, text, inpainter));
			onRegion?.(index, cleaned);
			patches.push(cleaned);
		}
		return patches;
	});
}

/**
 * Steps 3 and 5 for one area the user marked, such as a bubble the detector missed: reads the
 * text inside `box` and removes it. The area becomes a region of its own. An area without text has
 * an empty `source` and no patches.
 */
export async function readArea(input: {
	image: PixelSource;
	box: Box;
	models: PipelineModels;
	onEvent: PipelineListener;
}): Promise<{ region: TextRegion & { readonly source: string }; patches: Patch[] }> {
	const { image, models, onEvent } = input;
	const box = clampToImage(input.box, image);
	const ocr = await models.getOcr(onEvent);
	onEvent({ kind: 'stage', stage: 'read' });
	const [source = ''] = await timed('read', () => ocr.read(image, [box]));
	const region: TextRegion = { kind: 'bubble', bubble: box, texts: [box] };
	if (!source) return { region: { ...region, source }, patches: [] };
	const [patches = []] = await cleanPage({ image, regions: [region], models, onEvent });
	return { region: { ...region, source }, patches };
}

/**
 * Steps 1 to 5 for one image. Translation and text removal run in parallel, and `onBubble` gets
 * each region as soon as both are done for it, before the rest of the page. A translator that
 * retries reports a region again. `onEvent` gets nothing after the translate stage starts: text
 * removal downloads its models without reporting them, so the page reads as translating until it
 * is done.
 */
export async function translateImage(input: {
	image: PixelSource;
	models: PipelineModels;
	translate: PageTranslate;
	onEvent: PipelineListener;
	onBubble: (bubble: TranslatedBubble) => void;
	/** Translate only the text inside speech bubbles. */
	bubblesOnly: boolean;
}): Promise<{ page: TranslatedPage; patches: Patch[][] }> {
	const { image, models, onEvent, onBubble, bubblesOnly } = input;
	await models.startPageDownloads();
	const read = await readPage({ image, models, onEvent, bubblesOnly });
	onEvent({ kind: 'stage', stage: 'translate' });
	const translated = new Map<number, string>();
	const cleaned = new Map<number, readonly Patch[]>();
	const reportBubble = (index: number) => {
		const region = read.regions[index];
		const translation = translated.get(index);
		const patches = cleaned.get(index);
		if (region && translation !== undefined && patches) {
			onBubble({ index, region: { ...region, translation }, patches });
		}
	};
	const [translations, patches] = await Promise.all([
		read.regions.length > 0
			? timed('translate', () =>
					input.translate(
						read.regions.map((region) => region.source),
						(index, translation) => {
							translated.set(index, translation);
							reportBubble(index);
						}
					)
				)
			: Promise.resolve([]),
		cleanPage({
			image,
			regions: read.regions,
			models,
			onEvent: () => {},
			onRegion: (index, regionPatches) => {
				cleaned.set(index, regionPatches);
				reportBubble(index);
			}
		})
	]);
	if (translations.length !== read.regions.length) {
		throw new Error(
			`The translator returned ${translations.length} translations for ${read.regions.length} texts`
		);
	}
	const regions = read.regions.map((region, index) => ({
		...region,
		translation: translations[index] ?? ''
	}));
	return { page: { width: read.width, height: read.height, regions }, patches };
}
