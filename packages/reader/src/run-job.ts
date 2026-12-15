import {
	API_PROVIDER_NAMES,
	ApiTranslator,
	ApiTranslatorError,
	chromeTranslatorAvailability,
	cleanPage,
	contextFor,
	detectExecutionProvider,
	downloadedBytes,
	findLocalModel,
	getCachedPage,
	getChapterContext,
	getSeriesContext,
	locateSeries,
	LocalTranslator,
	missingApiSetting,
	modelSize,
	PipelineModels,
	putCachedPage,
	putChapterContext,
	putSeriesContext,
	readPage,
	recordPage,
	translateImage,
	translateWithChrome,
	type ApiConnection,
	type LocalModel,
	type ModelLibrary,
	type PageTranslate,
	type PageTranslator,
	type Patch,
	type ProgressListener
} from '@yomi/engine';
import { bytesToBase64 } from './base64';
import type {
	ChapterJob,
	ChapterProgress,
	ChapterResult,
	EncodedPatch,
	JobError,
	JobErrorCode,
	JobProgress,
	JobReport,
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
	if (error instanceof ApiTranslatorError) {
		return {
			code: error.fixedInSettings ? 'api-translator-setup' : 'failed',
			message: error.message
		};
	}
	return { code: 'failed', message: error instanceof Error ? error.message : String(error) };
}

type Report = (report: JobReport) => void;
type ReportProgress = (progress: JobProgress) => void;

export interface JobRunnerOptions {
	/** The document that can call Chrome's Window-only Translator API. */
	readonly chromeTranslator?: {
		readonly availability: typeof chromeTranslatorAvailability;
		readonly translate: typeof translateWithChrome;
	};
	/**
	 * Where a WebLLM model library is served. Without it, a job that asks for a local model fails.
	 */
	readonly modelLibraryUrl?: (library: ModelLibrary) => string;
	/**
	 * Reads where the API translator sends text and with which key. Without it, a job that asks for
	 * the API translator fails.
	 */
	readonly apiConnection?: () => Promise<ApiConnection>;
}

async function fetchImage(url: string, signal?: AbortSignal): Promise<ImageBitmap> {
	let response: Response;
	try {
		response = await fetch(url, { credentials: 'include', signal });
	} catch (error) {
		signal?.throwIfAborted();
		throw new JobFailure('image-unreadable', `Could not download the image: ${String(error)}`);
	}
	if (!response.ok)
		throw new JobFailure('image-unreadable', `The image server answered HTTP ${response.status}.`);
	try {
		return await createImageBitmap(await response.blob());
	} catch {
		signal?.throwIfAborted();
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

function cachedPatchEncoder(): (patch: Patch) => Promise<EncodedPatch> {
	const encodings = new Map<Patch, Promise<EncodedPatch>>();
	return (patch) => {
		let encoding = encodings.get(patch);
		if (!encoding) {
			encoding = encodePatch(patch);
			encodings.set(patch, encoding);
		}
		return encoding;
	};
}

async function withImage<T>(
	url: string,
	use: (image: ImageBitmap) => Promise<T>,
	signal?: AbortSignal
): Promise<T> {
	const image = await fetchImage(url, signal);
	try {
		signal?.throwIfAborted();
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

	/** Queues a job; if `signal` aborts before its turn, it rejects without running. */
	run(job: TranslateJob, report: Report, signal?: AbortSignal): Promise<JobResult> {
		return this.enqueue(() => this.runNow(job, report, signal), signal);
	}

	/**
	 * Queues the preparation of a chapter: reads its pages with OCR, in order, and saves the notes
	 * the local model takes on them, which every later translation of the chapter uses. A page that
	 * fails to load is left out. Aborting `signal` stops the preparation and saves nothing.
	 */
	prepareChapter(
		job: ChapterJob,
		report: (progress: ChapterProgress) => void,
		signal: AbortSignal
	): Promise<ChapterResult> {
		return this.enqueue(() => this.prepareChapterNow(job, report, signal), signal);
	}

	private enqueue<T>(work: () => Promise<T>, signal: AbortSignal | undefined): Promise<T> {
		const turn = this.queue.then(() => {
			signal?.throwIfAborted();
			return work();
		});
		this.queue = turn.catch(() => undefined);
		return turn;
	}

	private async prepareChapterNow(
		job: ChapterJob,
		report: (progress: ChapterProgress) => void,
		signal: AbortSignal
	): Promise<ChapterResult> {
		const { model, libraryUrl } = await this.checkLocalModel(job.localModel);
		const onDownload: ProgressListener = (progress) => report({ kind: 'download', progress });
		const total = job.imageUrls.length;
		const pages: (readonly string[])[] = [];
		let pagesRead = 0;
		for (const [index, imageUrl] of job.imageUrls.entries()) {
			signal.throwIfAborted();
			report({ kind: 'read', done: index, total });
			const texts = await this.pageTexts(imageUrl, job, onDownload, signal).catch(
				(error: unknown) => {
					if (error instanceof JobFailure && error.code === 'image-unreadable') return undefined;
					throw error;
				}
			);
			if (texts) pagesRead += 1;
			pages.push(texts ?? []);
		}
		if (pagesRead === 0) {
			throw new JobFailure('image-unreadable', 'Yomi could not load any page of this chapter.');
		}
		if (pages.every((texts) => texts.length === 0)) {
			throw new JobFailure('failed', 'Yomi found no text on the pages of this chapter.');
		}
		signal.throwIfAborted();
		report({ kind: 'load-translator' });
		const translator = await this.localTranslator(model, libraryUrl, onDownload);
		const notes = await translator.readChapter({
			pages,
			target: job.targetLanguage,
			signal,
			onBatch: (done, batches) => report({ kind: 'take-notes', done, total: batches })
		});
		signal.throwIfAborted();
		await putChapterContext({
			...notes,
			chapter: job.pageUrl,
			target: job.targetLanguage,
			pageCount: total,
			pagesRead,
			preparedAt: Date.now()
		});
		return { pageCount: total, pagesRead };
	}

	/** The texts of a page in reading order, from its saved translation when there is one. */
	private async pageTexts(
		imageUrl: string,
		job: ChapterJob,
		onDownload: ProgressListener,
		signal: AbortSignal
	): Promise<string[]> {
		const cached = await getCachedPage(imageUrl, job.targetLanguage, job.bubblesOnly);
		signal.throwIfAborted();
		if (cached) return cached.regions.map((region) => region.source);
		await this.models.startPageDownloads();
		const page = await withImage(
			imageUrl,
			(image) =>
				readPage({
					image,
					models: this.models,
					bubblesOnly: job.bubblesOnly,
					onEvent: (event) => {
						if (event.kind === 'download') onDownload(event.progress);
					}
				}),
			signal
		);
		return page.regions.map((region) => region.source);
	}

	/**
	 * Steps 0 to 5 for one image, or, for a cached page, only the text removal under its boxes. Each
	 * bubble the pipeline finishes early is reported before the result.
	 */
	private async runNow(
		job: TranslateJob,
		report: Report,
		signal?: AbortSignal
	): Promise<JobResult> {
		const reportProgress: ReportProgress = (progress) => report({ kind: 'progress', progress });
		const cached = job.force
			? undefined
			: await getCachedPage(job.imageUrl, job.targetLanguage, job.bubblesOnly);
		if (cached) {
			const page = { width: cached.width, height: cached.height, regions: cached.regions };
			return withImage(job.imageUrl, async (image) => {
				reportProgress({ kind: 'stage', stage: 'repaint' });
				const patches = await cleanPage({
					image,
					regions: page.regions,
					models: this.models,
					onEvent: reportProgress
				});
				return { page, patches: await Promise.all(patches.map(encodePatch)), fromCache: true };
			});
		}
		const translate = await this.prepareTranslator(job, reportProgress, signal);
		return withImage(job.imageUrl, async (image) => {
			const encode = cachedPatchEncoder();
			let bubblesSent = Promise.resolve();
			const { page, patches } = await translateImage({
				image,
				models: this.models,
				translate,
				onEvent: reportProgress,
				bubblesOnly: job.bubblesOnly,
				onBubble: ({ index, region, patches }) => {
					bubblesSent = bubblesSent.then(async () =>
						report({
							kind: 'bubble',
							bubble: {
								index,
								width: image.width,
								height: image.height,
								region,
								patches: await Promise.all(patches.map(encode))
							}
						})
					);
				}
			});
			await putCachedPage({
				...page,
				imageUrl: job.imageUrl,
				target: job.targetLanguage,
				savedAt: Date.now(),
				bubblesOnly: job.bubblesOnly
			});
			const encoded = await Promise.all(patches.map(encode));
			await bubblesSent;
			return { page, patches: encoded, fromCache: false };
		});
	}

	/** Checks that the chosen translator can run before any model works on the image. */
	private async prepareTranslator(
		job: TranslateJob,
		report: ReportProgress,
		signal?: AbortSignal
	): Promise<PageTranslate> {
		switch (job.translator) {
			case 'chrome':
				return this.prepareChromeTranslator(job);
			case 'local':
				return this.withSeriesContext(job, await this.prepareLocalTranslator(job, report));
			case 'api':
				return this.withSeriesContext(job, await this.prepareApiTranslator(signal));
			default: {
				const _exhaustive: never = job.translator;
				return _exhaustive;
			}
		}
	}

	private async prepareChromeTranslator(job: TranslateJob): Promise<PageTranslate> {
		const chrome = this.options.chromeTranslator;
		const availability = await (chrome?.availability ?? chromeTranslatorAvailability)(
			job.targetLanguage
		);
		if (availability === 'unsupported' || availability === 'unavailable') {
			throw new JobFailure(
				'chrome-translator-unsupported',
				"Chrome's translator is not available in this browser."
			);
		}
		if (availability !== 'available') {
			throw new JobFailure(
				'chrome-translator-download',
				"Download Chrome's Japanese language pack in Yomi's settings."
			);
		}
		return (texts) => (chrome?.translate ?? translateWithChrome)(texts, job.targetLanguage);
	}

	private async prepareLocalTranslator(
		job: TranslateJob,
		report: ReportProgress
	): Promise<PageTranslator> {
		const { model, libraryUrl } = await this.checkLocalModel(job.localModel);
		report({ kind: 'stage', stage: 'load-translator' });
		return this.localTranslator(model, libraryUrl, (progress) =>
			report({ kind: 'download', progress })
		);
	}

	/** Checks that the local model can run here and is downloaded, before any model works. */
	private async checkLocalModel(
		modelId: string
	): Promise<{ model: LocalModel; libraryUrl: string }> {
		const model = findLocalModel(modelId);
		if (!model) throw new JobFailure('local-model-missing', `Unknown local model ${modelId}.`);
		const libraryUrl = this.options.modelLibraryUrl?.(model.library);
		if (!libraryUrl)
			throw new JobFailure('local-model-missing', 'The local model runs only in the extension.');
		if ((await detectExecutionProvider()) !== 'webgpu')
			throw new JobFailure(
				'webgpu-required',
				"The local model needs WebGPU, which this browser does not offer. Choose another translator in Yomi's settings."
			);
		if ((await downloadedBytes(model)) < modelSize(model)) {
			throw new JobFailure(
				'local-model-missing',
				`Download ${model.name} in Yomi's settings first.`
			);
		}
		return { model, libraryUrl };
	}

	private async prepareApiTranslator(signal?: AbortSignal): Promise<PageTranslator> {
		const readConnection = this.options.apiConnection;
		if (!readConnection)
			throw new JobFailure('api-translator-setup', 'Your API key works only in the extension.');
		const connection = await readConnection();
		const missing = missingApiSetting(connection);
		if (missing) {
			throw new JobFailure(
				'api-translator-setup',
				`Enter the ${missing} for ${API_PROVIDER_NAMES[connection.provider]} in Yomi's settings.`
			);
		}
		return new ApiTranslator(connection, signal);
	}

	/** Translates each page with the series context, and records the page in it afterwards. */
	private withSeriesContext(job: TranslateJob, translator: PageTranslator): PageTranslate {
		return async (texts, onTranslation) => {
			const location = locateSeries(job.pageUrl);
			const context = contextFor(await getSeriesContext(location.series), location);
			const answer = await translator.translatePage({
				texts,
				target: job.targetLanguage,
				context,
				chapter:
					job.translator === 'local'
						? await getChapterContext(job.pageUrl, job.targetLanguage)
						: undefined,
				onTranslation
			});
			const lines = texts.map((source, index) => ({
				source,
				translation: answer.translations[index] ?? ''
			}));
			await putSeriesContext(recordPage(context, lines, answer.refresh));
			return answer.translations;
		};
	}

	private localTranslator(
		model: LocalModel,
		libraryUrl: string,
		onProgress: ProgressListener
	): Promise<LocalTranslator> {
		if (this.local?.modelId !== model.id) {
			const previous = this.local?.translator;
			void previous?.then((translator) => translator.unload()).catch(() => undefined);
			const translator = LocalTranslator.load(model, libraryUrl, { onProgress });
			this.local = { modelId: model.id, translator };
			translator.catch(() => {
				if (this.local?.translator === translator) this.local = undefined;
			});
		}
		return this.local.translator;
	}
}
