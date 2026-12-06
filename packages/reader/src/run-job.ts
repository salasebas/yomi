import {
	chromeTranslatorAvailability,
	cleanPage,
	contextFor,
	detectExecutionProvider,
	downloadedBytes,
	downloadModels,
	findLocalModel,
	getCachedPage,
	LANGUAGE_NAMES,
	getSeriesContext,
	locateSeries,
	LocalTranslator,
	modelSize,
	PipelineModels,
	pipelineModels,
	putCachedPage,
	putSeriesContext,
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
	JobError,
	JobErrorCode,
	JobProgress,
	JobResult,
	TranslateJob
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

/** A translator that can run: Chrome's, or a downloaded local model on WebGPU. */
type ReadyTranslator =
	| { readonly kind: 'chrome'; readonly translate: PageTranslate }
	| { readonly kind: 'local'; readonly model: LocalModel; readonly libraryUrl: string };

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
				? { kind: 'download', progress: event.progress }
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
 * Runs translation jobs one at a time: the models share one GPU and one WASM heap. Create one per
 * page or document. ONNX Runtime has a single WASM instance there, and two runners would run
 * models at the same time on it.
 */
export class JobRunner {
	private readonly models = new PipelineModels();
	private local: { modelId: string; translator: Promise<LocalTranslator> } | undefined;
	private queue: Promise<unknown> = Promise.resolve();

	constructor(private readonly options: JobRunnerOptions) {}

	/**
	 * Queues a job in submission order and starts downloading the models it needs right away, so
	 * every job that waits on a download reports it. If `signal` aborts before the job runs, it
	 * rejects without running.
	 */
	run(job: TranslateJob, report: Report, signal?: AbortSignal): Promise<JobResult> {
		const downloaded = this.download(job, report);
		downloaded.catch(() => undefined);
		const turn = this.queue.then(async () => {
			signal?.throwIfAborted();
			await downloaded;
			signal?.throwIfAborted();
			return this.runNow(job, report);
		});
		this.queue = turn.catch(() => undefined);
		return turn;
	}

	/**
	 * Downloads the models a new translation runs, once its translator is known to work, as one
	 * download. A saved page needs no download: the inpainter loads only if a bubble needs it.
	 */
	private async download(job: TranslateJob, report: Report): Promise<void> {
		const saved =
			!job.force &&
			(await getCachedPage(job.imageUrl, job.sourceLanguage, job.targetLanguage)) !== undefined;
		if (saved) return;
		await this.readyTranslator(job);
		const models = pipelineModels(job.sourceLanguage, await detectExecutionProvider());
		let downloading = false;
		await downloadModels(models, (progress) => {
			downloading = true;
			report({ kind: 'download', progress });
		});
		if (downloading) report({ kind: 'queued' });
	}

	/** Steps 0 to 5 for one image, or, for a cached page, only the text removal under its boxes. */
	private async runNow(job: TranslateJob, report: Report): Promise<JobResult> {
		const onEvent = reportPipeline(report);
		const cached = job.force
			? undefined
			: await getCachedPage(job.imageUrl, job.sourceLanguage, job.targetLanguage);
		if (cached) {
			const page = { width: cached.width, height: cached.height, regions: cached.regions };
			return withImage(job.imageUrl, async (image) => {
				report({ kind: 'stage', stage: 'repaint' });
				const patches = await cleanPage(image, page.regions, this.models, onEvent);
				return { page, patches: await Promise.all(patches.map(encodePatch)), fromCache: true };
			});
		}
		const translate = await this.prepareTranslator(job, report);
		return withImage(job.imageUrl, async (image) => {
			const { page, patches } = await translateImage({
				image,
				language: job.sourceLanguage,
				models: this.models,
				translate,
				onEvent
			});
			await putCachedPage({
				...page,
				imageUrl: job.imageUrl,
				source: job.sourceLanguage,
				target: job.targetLanguage,
				savedAt: Date.now()
			});
			return { page, patches: await Promise.all(patches.map(encodePatch)), fromCache: false };
		});
	}

	private async prepareTranslator(job: TranslateJob, report: Report): Promise<PageTranslate> {
		const ready = await this.readyTranslator(job);
		if (ready.kind === 'chrome') return ready.translate;
		report({ kind: 'stage', stage: 'load-translator' });
		const translator = await this.localTranslator(ready.model, ready.libraryUrl, report);
		return async (texts) => {
			const location = locateSeries(job.pageUrl);
			const context = contextFor(await getSeriesContext(location.series), location);
			const answer = await translator.translatePage({
				texts,
				source: job.sourceLanguage,
				target: job.targetLanguage,
				context
			});
			const lines = texts.map((source, index) => ({
				source,
				translation: answer.translations[index] ?? ''
			}));
			await putSeriesContext(recordPage(context, lines, answer.refresh));
			return answer.translations;
		};
	}

	/** Fails the job when its translator cannot run, before any model downloads or reads the image. */
	private async readyTranslator(job: TranslateJob): Promise<ReadyTranslator> {
		if (job.translator === 'chrome') {
			const chrome = this.options.chromeTranslator;
			const pair = { source: job.sourceLanguage, target: job.targetLanguage };
			const availability = await (chrome?.availability ?? chromeTranslatorAvailability)(pair);
			if (availability === 'unsupported' || availability === 'unavailable') {
				throw new JobFailure(
					'chrome-translator-unsupported',
					"Chrome's translator is not available in this browser. Choose the local model in Yomi's settings."
				);
			}
			if (availability !== 'available') {
				throw new JobFailure(
					'chrome-translator-download',
					`Download Chrome's ${LANGUAGE_NAMES[job.sourceLanguage]} language pack in Yomi's settings.`
				);
			}
			return {
				kind: 'chrome',
				translate: (texts) => (chrome?.translate ?? translateWithChrome)(texts, pair)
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
		return { kind: 'local', model, libraryUrl };
	}

	private localTranslator(
		model: LocalModel,
		libraryUrl: string,
		report: Report
	): Promise<LocalTranslator> {
		if (this.local?.modelId !== model.id) {
			const previous = this.local?.translator;
			void previous?.then((translator) => translator.unload()).catch(() => undefined);
			const translator = LocalTranslator.load(model, libraryUrl, (progress) =>
				report({ kind: 'download', progress })
			);
			this.local = { modelId: model.id, translator };
			translator.catch(() => {
				if (this.local?.translator === translator) this.local = undefined;
			});
		}
		return this.local.translator;
	}
}
