import { Detector } from './detection/detector';
import { buildRegions, type TextRegion } from './detection/regions';
import { clampToImage, type Box } from './geometry';
import { readPixels, type PixelSource } from './image';
import {
	Inpainter,
	removeLetters,
	removeText,
	type Patch,
	type TextRemoval
} from './inpainting/remove';
import { TextSegmenter } from './inpainting/text-segmenter';
import { detectExecutionProvider } from './gpu';
import { DETECTOR, INPAINTER, mangaOcr, TEXT_SEGMENTER } from './models';
import { MangaOcr } from './ocr/manga-ocr';
import type { Lettering } from './rendering/lettering';
import type { DownloadProgress, ModelDefinition } from './storage/model-store';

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
	| { readonly kind: 'download'; readonly model: string; readonly progress: DownloadProgress }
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

	getDetector(onEvent: PipelineListener): Promise<Detector> {
		this.detector ??= Detector.load(reportDownload(DETECTOR, onEvent));
		this.detector.catch(() => (this.detector = undefined));
		return this.detector;
	}

	getOcr(onEvent: PipelineListener): Promise<MangaOcr> {
		this.ocr ??= detectExecutionProvider().then((provider) =>
			MangaOcr.load(provider, reportDownload(mangaOcr(provider), onEvent))
		);
		this.ocr.catch(() => (this.ocr = undefined));
		return this.ocr;
	}

	getInpainter(onEvent: PipelineListener): Promise<Inpainter> {
		this.inpainter ??= detectExecutionProvider().then((provider) =>
			Inpainter.load(provider, reportDownload(INPAINTER, onEvent))
		);
		this.inpainter.catch(() => (this.inpainter = undefined));
		return this.inpainter;
	}

	getTextSegmenter(onEvent: PipelineListener): Promise<TextSegmenter> {
		this.textSegmenter ??= detectExecutionProvider().then((provider) =>
			TextSegmenter.load(provider, reportDownload(TEXT_SEGMENTER, onEvent))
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

function reportDownload(model: ModelDefinition, onEvent: PipelineListener) {
	return (progress: DownloadProgress) => onEvent({ kind: 'download', model: model.id, progress });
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

/** Step 5: removes the source text of every region. Returns the patches of each region, in order. */
export async function cleanPage(input: {
	image: PixelSource;
	regions: readonly TextRegion[];
	models: PipelineModels;
	removal: TextRemoval;
	onEvent: PipelineListener;
}): Promise<Patch[][]> {
	const { image, regions, models, onEvent } = input;
	return timed('clean', async () => {
		const pixels = readPixels(image, { x1: 0, y1: 0, x2: image.width, y2: image.height });
		const inpainter = () => models.getInpainter(onEvent);
		const hasText = regions.some((region) => region.texts.length > 0);
		const text =
			input.removal === 'text-mask' && hasText
				? await (await models.getTextSegmenter(onEvent)).segment(image)
				: undefined;
		const patches: Patch[][] = [];
		for (const region of regions) {
			const own: Patch[] = [];
			for (const box of region.texts) {
				own.push(
					text
						? await removeLetters(image, pixels, box, text, inpainter)
						: await removeText(image, pixels, box, inpainter)
				);
			}
			patches.push(own);
		}
		return patches;
	});
}

/**
 * Steps 3 and 5 for one area the user marked, such as a bubble the detector missed: reads the
 * text inside `box` and removes it. The area becomes a region of its own.
 */
export async function readArea(input: {
	image: PixelSource;
	box: Box;
	models: PipelineModels;
	removal: TextRemoval;
	onEvent: PipelineListener;
}): Promise<{ region: TextRegion & { readonly source: string }; patches: Patch[] }> {
	const { image, models, onEvent } = input;
	const box = clampToImage(input.box, image);
	const ocr = await models.getOcr(onEvent);
	onEvent({ kind: 'stage', stage: 'read' });
	const [source = ''] = await timed('read', () => ocr.read(image, [box]));
	const region: TextRegion = { kind: 'bubble', bubble: box, texts: [box] };
	const [patches = []] = await cleanPage({
		image,
		regions: [region],
		models,
		removal: input.removal,
		onEvent
	});
	return { region: { ...region, source }, patches };
}

/** Steps 1 to 5 for one image. Translation and text removal run in parallel. */
export async function translateImage(input: {
	image: PixelSource;
	models: PipelineModels;
	translate: PageTranslate;
	removal: TextRemoval;
	onEvent: PipelineListener;
}): Promise<{ page: TranslatedPage; patches: Patch[][] }> {
	const { image, models, onEvent } = input;
	const read = await readPage(image, models, onEvent);
	onEvent({ kind: 'stage', stage: 'translate' });
	const [translations, patches] = await Promise.all([
		read.regions.length > 0
			? timed('translate', () => input.translate(read.regions.map((region) => region.source)))
			: Promise.resolve([]),
		cleanPage({ image, regions: read.regions, models, removal: input.removal, onEvent })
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
