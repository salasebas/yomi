import {
	chromeTranslatorAvailability,
	cleanPage,
	contextFor,
	detectExecutionProvider,
	downloadedBytes,
	findLocalModel,
	getCachedPage,
	getSeriesContext,
	locateSeries,
	LocalTranslator,
	modelSize,
	PipelineModels,
	putCachedPage,
	putSeriesContext,
	readArea,
	readingIndex,
	recordPage,
	translateImage,
	translateWithChrome,
	type LocalModel,
	type PageTranslate,
	type Patch,
	type PipelineEvent
} from '@yomi/engine';
import { bytesToBase64 } from './base64';
import type {
	EncodedPatch,
	Job,
	JobError,
	JobErrorCode,
	JobProgress,
	JobResult,
	ReadAreaJob,
	ResultOf,
	SavePageJob,
	TranslateBubbleJob,
	TranslatePageJob
} from './job';

export class JobFailure extends Error {
	constructor(
		readonly code: JobErrorCode,
		message: string
	) {
		super(message);
		this.name = 'JobFailure';
	}
}

export function toJobError(error: unknown): JobError {
	if (error instanceof JobFailure) return { code: error.code, message: error.message };
	return { code: 'failed', message: error instanceof Error ? error.message : String(error) };
}

type Report = (progress: JobProgress) => void;

/** The translator a job chose, and the page it works for. */
type TranslatorChoice = Pick<
	TranslatePageJob,
	'pageUrl' | 'targetLanguage' | 'translator' | 'localModel'
>;

/** Translates text `index` of a page, given every text of the page and its current translation. */
type BubbleTranslate = (input: {
	texts: readonly string[];
	translations: readonly string[];
	index: number;
}) => Promise<string>;

interface Translate {
	readonly page: PageTranslate;
	readonly bubble: BubbleTranslate;
}

export interface JobRunnerOptions {
	/** The document that can call Chrome's Window-only Translator API. */
	readonly chromeTranslator?: {
		readonly availability: typeof chromeTranslatorAvailability;
		readonly translate: typeof translateWithChrome;
	};
	/**
	 * Where the WebLLM library of a local model is served. Without it, a job that asks for a local
	 * model fails.
	 */
	readonly modelLibraryUrl?: (model: LocalModel) => string;
}

async function fetchImage(url: string): Promise<ImageBitmap> {
	let response: Response;
	try {
		response = await fetch(url, { credentials: 'include' });
	} catch (error) {
		throw new JobFailure('image-unreadable', `Could not download the image: ${String(error)}`);
	}
	if (!response.ok)
		throw new JobFailure('image-unreadable', `The image server answered HTTP ${response.status}.`);
	try {
		return await createImageBitmap(await response.blob());
	} catch {
		throw new JobFailure('image-unreadable', 'The image format is not supported.');
	}
}

function encodePatches(patches: readonly Patch[]): Promise<EncodedPatch[]> {
	return Promise.all(patches.map(encodePatch));
}

async function encodePatch(patch: Patch): Promise<EncodedPatch> {
	const canvas = new OffscreenCanvas(patch.pixels.width, patch.pixels.height);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('2D canvas is unavailable');
	context.putImageData(patch.pixels, 0, 0);
	const blob = await canvas.convertToBlob({ type: 'image/png' });
	return { box: patch.box, png: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) };
}

function reportPipeline(report: Report) {
	return (event: PipelineEvent) =>
		report(
			event.kind === 'download'
				? { kind: 'download', model: event.model, progress: event.progress }
				: { kind: 'stage', stage: event.stage }
		);
}

async function withImage<T>(url: string, use: (image: ImageBitmap) => Promise<T>): Promise<T> {
	const image = await fetchImage(url);
	try {
		return await use(image);
	} finally {
		image.close();
	}
}

/**
 * Runs jobs one at a time: the models share one GPU and one WASM heap. Create one per page or
 * document. ONNX Runtime has a single WASM instance there, and two runners would run models at the
 * same time on it.
 */
export class JobRunner {
	private readonly models = new PipelineModels();
	private local: { modelId: string; translator: Promise<LocalTranslator> } | undefined;
	private queue: Promise<unknown> = Promise.resolve();

	constructor(private readonly options: JobRunnerOptions) {}

	/**
	 * Queues a job that uses the models; if `signal` aborts before its turn, it rejects without
	 * running. A save needs no model, so it runs at once and never waits on a page.
	 */
	run(job: Job, report: Report, signal?: AbortSignal): Promise<JobResult> {
		if (job.kind === 'save-page') return this.savePage(job);
		const turn = this.queue.then(() => {
			signal?.throwIfAborted();
			return this.runNow(job, report);
		});
		this.queue = turn.catch(() => undefined);
		return turn;
	}

	private runNow(job: Exclude<Job, { kind: 'save-page' }>, report: Report): Promise<JobResult> {
		switch (job.kind) {
			case 'translate-page':
				return this.translatePage(job, report);
			case 'read-area':
				return this.readArea(job, report);
			case 'translate-bubble':
				return this.translateBubble(job, report);
			default: {
				const _exhaustive: never = job;
				return _exhaustive;
			}
		}
	}

	/** Steps 0 to 5 for one image, or, for a saved page, only the text removal under its boxes. */
	private async translatePage(
		job: TranslatePageJob,
		report: Report
	): Promise<ResultOf<'translate-page'>> {
		const onEvent = reportPipeline(report);
		const cached = job.force ? undefined : await getCachedPage(job.imageUrl, job.targetLanguage);
		if (cached) {
			const page = { width: cached.width, height: cached.height, regions: cached.regions };
			return withImage(job.imageUrl, async (image) => {
				report({ kind: 'stage', stage: 'repaint' });
				const patches = await cleanPage({
					image,
					regions: page.regions,
					models: this.models,
					removal: job.textRemoval,
					onEvent
				});
				return {
					kind: 'translate-page',
					page,
					patches: await Promise.all(patches.map(encodePatches)),
					fromCache: true,
					edited: cached.edited ?? false
				};
			});
		}
		const translate = await this.prepareTranslator(job, report);
		return withImage(job.imageUrl, async (image) => {
			const { page, patches } = await translateImage({
				image,
				models: this.models,
				translate: translate.page,
				removal: job.textRemoval,
				onEvent
			});
			await putCachedPage({
				...page,
				imageUrl: job.imageUrl,
				target: job.targetLanguage,
				savedAt: Date.now()
			});
			return {
				kind: 'translate-page',
				page,
				patches: await Promise.all(patches.map(encodePatches)),
				fromCache: false,
				edited: false
			};
		});
	}

	private async readArea(job: ReadAreaJob, report: Report): Promise<ResultOf<'read-area'>> {
		const translate = await this.prepareTranslator(job, report);
		return withImage(job.imageUrl, async (image) => {
			const { region, patches } = await readArea({
				image,
				box: job.box,
				models: this.models,
				removal: job.textRemoval,
				onEvent: reportPipeline(report)
			});
			if (!region.source) throw new JobFailure('no-text', 'Yomi found no text in that area.');
			const index = readingIndex(job.regions, region);
			const regions = [
				...job.regions.slice(0, index),
				{ ...region, translation: '' },
				...job.regions.slice(index)
			];
			report({ kind: 'stage', stage: 'translate' });
			const translation = await translate.bubble({
				texts: regions.map((other) => other.source),
				translations: regions.map((other) => other.translation),
				index
			});
			return {
				kind: 'read-area',
				region: { ...region, translation },
				patches: await encodePatches(patches)
			};
		});
	}

	private async translateBubble(
		job: TranslateBubbleJob,
		report: Report
	): Promise<ResultOf<'translate-bubble'>> {
		const translate = await this.prepareTranslator(job, report);
		report({ kind: 'stage', stage: 'translate' });
		return { kind: 'translate-bubble', translation: await translate.bubble(job) };
	}

	private async savePage(job: SavePageJob): Promise<ResultOf<'save-page'>> {
		await putCachedPage({
			...job.page,
			imageUrl: job.imageUrl,
			target: job.targetLanguage,
			savedAt: Date.now(),
			edited: true
		});
		return { kind: 'save-page' };
	}

	/** Checks that the chosen translator can run before any model works on the image. */
	private async prepareTranslator(job: TranslatorChoice, report: Report): Promise<Translate> {
		if (job.translator === 'chrome') {
			const chrome = this.options.chromeTranslator;
			const availability = await (chrome?.availability ?? chromeTranslatorAvailability)(
				job.targetLanguage
			);
			if (availability === 'unsupported' || availability === 'unavailable') {
				throw new JobFailure(
					'chrome-translator-unsupported',
					"Chrome's translator is not available in this browser. Choose the local model in Yomi's settings."
				);
			}
			if (availability !== 'available') {
				throw new JobFailure(
					'chrome-translator-download',
					"Download Chrome's Japanese language pack in Yomi's settings."
				);
			}
			const translate = chrome?.translate ?? translateWithChrome;
			return {
				page: (texts) => translate(texts, job.targetLanguage),
				bubble: async ({ texts, index }) => {
					const [translation = ''] = await translate([texts[index] ?? ''], job.targetLanguage);
					return translation;
				}
			};
		}

		const model = findLocalModel(job.localModel);
		if (!model)
			throw new JobFailure('local-model-missing', `Unknown local model ${job.localModel}.`);
		const libraryUrl = this.options.modelLibraryUrl?.(model);
		if (!libraryUrl)
			throw new JobFailure('local-model-missing', 'The local model runs only in the extension.');
		if ((await detectExecutionProvider()) !== 'webgpu')
			throw new JobFailure(
				'webgpu-required',
				"The local model needs WebGPU, which this browser does not offer. Choose Chrome's translator in Yomi's settings."
			);
		if ((await downloadedBytes(model)) < modelSize(model)) {
			throw new JobFailure(
				'local-model-missing',
				`Download ${model.name} in Yomi's settings first.`
			);
		}
		report({ kind: 'stage', stage: 'load-translator' });
		const translator = await this.localTranslator(model, libraryUrl, report);
		const location = locateSeries(job.pageUrl);
		return {
			page: async (texts) => {
				const context = contextFor(await getSeriesContext(location.series), location);
				const answer = await translator.translatePage({
					texts,
					target: job.targetLanguage,
					context
				});
				const lines = texts.map((source, index) => ({
					source,
					translation: answer.translations[index] ?? ''
				}));
				await putSeriesContext(recordPage(context, lines, answer.refresh));
				return answer.translations;
			},
			bubble: async (input) =>
				translator.translateBubble({
					...input,
					target: job.targetLanguage,
					context: contextFor(await getSeriesContext(location.series), location)
				})
		};
	}

	private localTranslator(
		model: LocalModel,
		libraryUrl: string,
		report: Report
	): Promise<LocalTranslator> {
		if (this.local?.modelId !== model.id) {
			const previous = this.local?.translator;
			void previous?.then((translator) => translator.unload()).catch(() => undefined);
			const translator = LocalTranslator.load(model, libraryUrl, {
				onProgress: (progress) => report({ kind: 'download', model: model.id, progress })
			});
			this.local = { modelId: model.id, translator };
			translator.catch(() => {
				if (this.local?.translator === translator) this.local = undefined;
			});
		}
		return this.local.translator;
	}
}
