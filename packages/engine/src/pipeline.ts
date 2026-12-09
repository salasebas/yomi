import { Detector } from './detection/detector';
import { buildRegions, type TextRegion } from './detection/regions';
import { readPixels, type PixelSource } from './image';
import { Inpainter, removeLetters, type Patch } from './inpainting/remove';
import { TextSegmenter } from './inpainting/text-segmenter';
import { detectExecutionProvider } from './gpu';
import { DETECTOR, INPAINTER, mangaOcr, pageModels, TEXT_SEGMENTER } from './models';
import { MangaOcr } from './ocr/manga-ocr';
import {
	downloadModel,
	modelSize,
	type DownloadProgress,
	type ModelDefinition,
	type ProgressListener
} from './storage/model-store';

export type PageRegion = TextRegion & { readonly source: string; readonly translation: string };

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

/** Translates the texts of one page, in reading order, returning one translation per text. */
export type PageTranslate = (texts: readonly string[]) => Promise<readonly string[]>;

/** Loads each model the first time a stage needs it and keeps it for the next pages. */
export class PipelineModels {
	private detector?: Promise<Detector>;
	private ocr?: Promise<MangaOcr>;
	private inpainter?: Promise<Inpainter>;
	private textSegmenter?: Promise<TextSegmenter>;
	private pageDownloads?: Promise<void>;
	/** Each page model's progress while the page downloads run. */
	private pageProgress?: Map<string, DownloadProgress>;

	/**
	 * Starts downloading every model a page with text needs, all at once, so they arrive while the
	 * detector loads and runs, and resolves once they have started. Each stage joins its model's
	 * download when it loads the model, and reports the progress of all of them from there. When a
	 * download fails here, the stage that needs the model starts it again and reports the error if
	 * it fails again.
	 */
	async startPageDownloads(): Promise<void> {
		const models = pageModels(await detectExecutionProvider());
		if (this.pageDownloads) return;
		const progress = new Map(
			models.map((model) => [model.id, { loaded: 0, total: modelSize(model) }])
		);
		this.pageProgress = progress;
		this.pageDownloads = Promise.all(
			models.map((model) =>
				downloadModel(model, { onProgress: (update) => progress.set(model.id, update) })
			)
		).then(
			() => {
				this.pageProgress = undefined;
			},
			() => {
				this.pageProgress = undefined;
				this.pageDownloads = undefined;
			}
		);
	}

	/** A listener that reports a model's download, summed with the page models while they run. */
	private reportDownload(model: ModelDefinition, onEvent: PipelineListener): ProgressListener {
		return (progress) => {
			const page = this.pageProgress;
			onEvent({
				kind: 'download',
				progress: page?.has(model.id) ? sumProgress(page.values()) : progress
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

function sumProgress(downloads: Iterable<DownloadProgress>): DownloadProgress {
	let loaded = 0;
	let total = 0;
	for (const download of downloads) {
		loaded += download.loaded;
		total += download.total;
	}
	return { loaded, total };
}

export interface ReadPage {
	readonly width: number;
	readonly height: number;
	readonly regions: readonly (TextRegion & { readonly source: string })[];
}

/** Steps 1 to 3: finds the text regions and reads them in reading order. */
export async function readPage(
	image: PixelSource,
	models: PipelineModels,
	onEvent: PipelineListener
): Promise<ReadPage> {
	const detector = await models.getDetector(onEvent);
	onEvent({ kind: 'stage', stage: 'detect' });
	const regions = buildRegions(await timed('detect', () => detector.detect(image)));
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

/** Step 5: removes the source text of every region. */
export async function cleanPage(input: {
	image: PixelSource;
	regions: readonly TextRegion[];
	models: PipelineModels;
	onEvent: PipelineListener;
}): Promise<Patch[]> {
	const { image, regions, models, onEvent } = input;
	return timed('clean', async () => {
		const boxes = regions.flatMap((region) => region.texts);
		if (boxes.length === 0) return [];
		const pixels = readPixels(image, { x1: 0, y1: 0, x2: image.width, y2: image.height });
		const inpainter = () => models.getInpainter(onEvent);
		const text = await (await models.getTextSegmenter(onEvent)).segment(image);
		const patches: Patch[] = [];
		for (const box of boxes) patches.push(await removeLetters(image, pixels, box, text, inpainter));
		return patches;
	});
}

/** Steps 1 to 5 for one image. Translation and text removal run in parallel. */
export async function translateImage(input: {
	image: PixelSource;
	models: PipelineModels;
	translate: PageTranslate;
	onEvent: PipelineListener;
}): Promise<{ page: TranslatedPage; patches: Patch[] }> {
	const { image, models, onEvent } = input;
	await models.startPageDownloads();
	const read = await readPage(image, models, onEvent);
	onEvent({ kind: 'stage', stage: 'translate' });
	const [translations, patches] = await Promise.all([
		read.regions.length > 0
			? timed('translate', () => input.translate(read.regions.map((region) => region.source)))
			: Promise.resolve([]),
		cleanPage({ image, regions: read.regions, models, onEvent })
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
