import { Detector } from './detection/detector';
import { buildRegions, readingDirection, type TextRegion } from './detection/regions';
import type { Box } from './geometry';
import { readPixels, type PixelSource } from './image';
import { Inpainter, removeText, type Patch } from './inpainting/remove';
import { detectExecutionProvider } from './gpu';
import { DETECTOR, INPAINTER, mangaOcr } from './models';
import { MangaOcr } from './ocr/manga-ocr';
import { PpOcr } from './ocr/pp-ocr';
import type { DownloadProgress, ModelDefinition } from './storage/model-store';
import { LINE_SEPARATORS, type SourceLanguage } from './translation/languages';

export type PageRegion = TextRegion & { readonly source: string; readonly translation: string };

export interface TranslatedPage {
	readonly width: number;
	readonly height: number;
	readonly regions: readonly PageRegion[];
}

export type PipelineStage = 'detect' | 'read' | 'translate';

export type PipelineEvent =
	| { readonly kind: 'download'; readonly model: string; readonly progress: DownloadProgress }
	| { readonly kind: 'stage'; readonly stage: PipelineStage };

export type PipelineListener = (event: PipelineEvent) => void;

/** Translates the texts of one page, in reading order, returning one translation per text. */
export type PageTranslate = (texts: readonly string[]) => Promise<readonly string[]>;

/** Reads the text of each box, in the order given. */
export interface TextReader {
	read(image: PixelSource, boxes: readonly Box[]): Promise<string[]>;
}

/** Loads each model the first time a stage needs it and keeps it for the next pages. */
export class PipelineModels {
	private detector?: Promise<Detector>;
	private readonly readers = new Map<SourceLanguage, Promise<TextReader>>();
	private inpainter?: Promise<Inpainter>;

	getDetector(onEvent: PipelineListener): Promise<Detector> {
		this.detector ??= Detector.load(reportDownload(DETECTOR, onEvent));
		this.detector.catch(() => (this.detector = undefined));
		return this.detector;
	}

	getReader(language: SourceLanguage, onEvent: PipelineListener): Promise<TextReader> {
		let reader = this.readers.get(language);
		if (!reader) {
			reader = detectExecutionProvider().then((provider): Promise<TextReader> =>
				language === 'ja'
					? MangaOcr.load(provider, reportDownload(mangaOcr(provider), onEvent))
					: PpOcr.load(language, provider, (model) => reportDownload(model, onEvent))
			);
			const loading = reader;
			this.readers.set(language, loading);
			loading.catch(() => {
				if (this.readers.get(language) === loading) this.readers.delete(language);
			});
		}
		return reader;
	}

	getInpainter(onEvent: PipelineListener): Promise<Inpainter> {
		this.inpainter ??= detectExecutionProvider().then((provider) =>
			Inpainter.load(provider, reportDownload(INPAINTER, onEvent))
		);
		this.inpainter.catch(() => (this.inpainter = undefined));
		return this.inpainter;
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

function reportDownload(model: ModelDefinition, onEvent: PipelineListener) {
	return (progress: DownloadProgress) => onEvent({ kind: 'download', model: model.id, progress });
}

export interface ReadPage {
	readonly width: number;
	readonly height: number;
	readonly regions: readonly (TextRegion & { readonly source: string })[];
}

/** Steps 1 to 3: finds the text regions and reads them, in `language`, in reading order. */
export async function readPage(
	image: PixelSource,
	language: SourceLanguage,
	models: PipelineModels,
	onEvent: PipelineListener
): Promise<ReadPage> {
	const detector = await models.getDetector(onEvent);
	onEvent({ kind: 'stage', stage: 'detect' });
	const detections = await timed('detect', () => detector.detect(image));
	const regions = buildRegions(detections, readingDirection(language, detections));
	const reader = await models.getReader(language, onEvent);
	onEvent({ kind: 'stage', stage: 'read' });
	const texts = await timed('read', () =>
		reader.read(
			image,
			regions.flatMap((region) => region.texts)
		)
	);
	let next = 0;
	const read = regions.flatMap((region) => {
		const source = region.texts
			.map(() => texts[next++] ?? '')
			.filter(Boolean)
			.join(LINE_SEPARATORS[language]);
		return source ? [{ ...region, source }] : [];
	});
	return { width: image.width, height: image.height, regions: read };
}

/** Step 5: removes the source text of every region. */
export async function cleanPage(
	image: PixelSource,
	regions: readonly TextRegion[],
	models: PipelineModels,
	onEvent: PipelineListener
): Promise<Patch[]> {
	return timed('clean', async () => {
		const pixels = readPixels(image, { x1: 0, y1: 0, x2: image.width, y2: image.height });
		const patches: Patch[] = [];
		for (const region of regions) {
			for (const box of region.texts) {
				patches.push(await removeText(image, pixels, box, () => models.getInpainter(onEvent)));
			}
		}
		return patches;
	});
}

/** Steps 1 to 5 for one image. Translation and text removal run in parallel. */
export async function translateImage(input: {
	image: PixelSource;
	language: SourceLanguage;
	models: PipelineModels;
	translate: PageTranslate;
	onEvent: PipelineListener;
}): Promise<{ page: TranslatedPage; patches: Patch[] }> {
	const { image, language, models, onEvent } = input;
	const read = await readPage(image, language, models, onEvent);
	onEvent({ kind: 'stage', stage: 'translate' });
	const [translations, patches] = await Promise.all([
		read.regions.length > 0
			? timed('translate', () => input.translate(read.regions.map((region) => region.source)))
			: Promise.resolve([]),
		cleanPage(image, read.regions, models, onEvent)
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
