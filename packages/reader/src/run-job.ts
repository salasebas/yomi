import {
	API_PROVIDER_NAMES,
	ApiTranslator,
	ApiTranslatorError,
	chromeTranslatorAvailability,
	cleanPage,
	detectExecutionProvider,
	downloadedBytes,
	findLocalModel,
	forgetExpired,
	imageKey,
	getCachedPage,
	listGlossaryTerms,
	locateSeries,
	LocalTranslator,
	missingApiSetting,
	modelSize,
	NanoSetupError,
	PipelineModels,
	prepareNano,
	putCachedPage,
	putEditedPage,
	readArea,
	readingIndex,
	termsForPage,
	translateWithTerms,
	translateImage,
	translateWithChrome,
	withSeriesContext,
	withoutPage,
	type ApiConnection,
	type LocalModel,
	type ModelLibrary,
	type PageTranslator,
	type Patch,
	type TextTranslator
} from '@yomi/engine';
import { bytesToBase64 } from './base64';
import type {
	EncodedPatch,
	Job,
	JobError,
	JobErrorCode,
	JobProgress,
	JobReport,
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
	if (error instanceof NanoSetupError) return { code: 'nano-setup', message: error.message };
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

/** A job that translates, and so needs a translator. */
type TranslatingJob = Exclude<Job, SavePageJob>;

export interface RunOptions {
	/** Drops the job if it aborts before its turn. */
	readonly signal?: AbortSignal;
	/** The job comes from an incognito tab, so it saves neither its result nor the series context. */
	readonly incognito: boolean;
}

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

export async function fetchImage(url: string): Promise<ImageBitmap> {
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

function encodePatches(
	patches: readonly Patch[],
	encode: (patch: Patch) => Promise<EncodedPatch> = encodePatch
): Promise<EncodedPatch[]> {
	return Promise.all(patches.map((patch) => encode(patch)));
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

async function withImage<T>(url: string, use: (image: ImageBitmap) => Promise<T>): Promise<T> {
	const image = await fetchImage(url);
	try {
		return await use(image);
	} finally {
		image.close();
	}
}

async function pageTerms(job: TranslatingJob, texts: readonly string[]) {
	return termsForPage({
		terms: await listGlossaryTerms(),
		texts,
		site: new URL(job.pageUrl).hostname
	});
}

/**
 * Runs jobs one at a time: the models share one GPU and one WASM heap. Create one per
 * page or document. ONNX Runtime has a single WASM instance there, and two runners would run
 * models at the same time on it.
 */
export class JobRunner {
	private readonly models = new PipelineModels();
	private local: { modelId: string; translator: Promise<LocalTranslator> } | undefined;
	private queue: Promise<unknown> = Promise.resolve();

	constructor(private readonly options: JobRunnerOptions) {}

	/**
	 * Queues a job; if `signal` aborts before its turn, it rejects without running. A save needs no
	 * model, so it runs at once and never waits on a page.
	 */
	run(job: Job, report: Report, options: RunOptions): Promise<JobResult> {
		if (job.kind === 'save-page') return this.savePage(job, options);
		const turn = this.queue.then(() => {
			options.signal?.throwIfAborted();
			return this.runNow(job, report, options);
		});
		this.queue = turn.catch(() => undefined);
		return turn;
	}

	private runNow(job: TranslatingJob, report: Report, options: RunOptions): Promise<JobResult> {
		switch (job.kind) {
			case 'translate-page':
				return this.translatePage(job, report, options);
			case 'read-area':
				return this.readArea(job, report, options);
			case 'translate-bubble':
				return this.translateBubble(job, report, options);
			default: {
				const _exhaustive: never = job;
				return _exhaustive;
			}
		}
	}

	/**
	 * Steps 0 to 5 for one image, or, for a saved page, only the text removal under its boxes. Each
	 * bubble the pipeline finishes early is reported before the result.
	 */
	private async translatePage(
		job: TranslatePageJob,
		report: Report,
		{ signal, incognito }: RunOptions
	): Promise<ResultOf<'translate-page'>> {
		const reportProgress: ReportProgress = (progress) => report({ kind: 'progress', progress });
		await forgetExpired(job.resultLifetime, Date.now());
		const key = job.cache === 'off' ? undefined : await imageKey(job.imageUrl);
		const cached =
			key === undefined || job.cache === 'replace'
				? undefined
				: await getCachedPage(key, job.targetLanguage, job.bubblesOnly, job.pageUrl);
		if (cached && (job.cache === 'read' || cached.edited)) {
			const page = { width: cached.width, height: cached.height, regions: cached.regions };
			return withImage(job.imageUrl, async (image) => {
				reportProgress({ kind: 'stage', stage: 'repaint' });
				const patches = await cleanPage({
					image,
					regions: page.regions,
					models: this.models,
					onEvent: reportProgress
				});
				return {
					kind: 'translate-page',
					page,
					patches: await Promise.all(patches.map((region) => encodePatches(region))),
					fromCache: true,
					edited: cached.edited ?? false
				};
			});
		}
		const translate = await this.prepareTranslator(job, reportProgress, { signal, incognito });
		return withImage(job.imageUrl, async (image) => {
			const encode = cachedPatchEncoder();
			let bubblesSent = Promise.resolve();
			const { page, patches } = await translateImage({
				image,
				models: this.models,
				translate: translate.page,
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
								patches: await encodePatches(patches, encode)
							}
						})
					);
				}
			});
			if (!incognito && key !== undefined) {
				await putCachedPage(
					{
						...page,
						imageKey: key,
						bubblesOnly: job.bubblesOnly,
						target: job.targetLanguage,
						pageUrl: job.pageUrl,
						pageTitle: job.pageTitle,
						savedAt: Date.now()
					},
					{ discardEdits: job.cache === 'replace' }
				);
			}
			const encoded = await Promise.all(patches.map((region) => encodePatches(region, encode)));
			await bubblesSent;
			return {
				kind: 'translate-page',
				page,
				patches: encoded,
				fromCache: false,
				edited: false
			};
		});
	}

	private async readArea(
		job: ReadAreaJob,
		report: Report,
		options: RunOptions
	): Promise<ResultOf<'read-area'>> {
		const reportProgress: ReportProgress = (progress) => report({ kind: 'progress', progress });
		const translate = await this.prepareTranslator(job, reportProgress, options);
		return withImage(job.imageUrl, async (image) => {
			const { region, patches } = await readArea({
				image,
				box: job.box,
				models: this.models,
				onEvent: reportProgress
			});
			if (!region.source) throw new JobFailure('no-text', 'Yomi found no text in that area.');
			const index = readingIndex(job.regions, region);
			const regions = job.regions.toSpliced(index, 0, { ...region, translation: '' });
			reportProgress({ kind: 'stage', stage: 'translate' });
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
		report: Report,
		options: RunOptions
	): Promise<ResultOf<'translate-bubble'>> {
		const reportProgress: ReportProgress = (progress) => report({ kind: 'progress', progress });
		const translate = await this.prepareTranslator(job, reportProgress, options);
		reportProgress({ kind: 'stage', stage: 'translate' });
		return { kind: 'translate-bubble', translation: await translate.bubble(job) };
	}

	private async savePage(
		{ page, imageUrl, targetLanguage, pageUrl, pageTitle, bubblesOnly }: SavePageJob,
		{ incognito }: RunOptions
	): Promise<ResultOf<'save-page'>> {
		if (!incognito) {
			await putEditedPage({
				...page,
				imageKey: await imageKey(imageUrl),
				target: targetLanguage,
				pageUrl,
				pageTitle,
				bubblesOnly,
				savedAt: Date.now()
			});
		}
		return { kind: 'save-page' };
	}

	/** Checks that the chosen translator can run before any model works on the image. */
	private async prepareTranslator(
		job: TranslatingJob,
		report: ReportProgress,
		{ signal, incognito }: RunOptions
	): Promise<TextTranslator> {
		switch (job.translator) {
			case 'chrome':
				return this.prepareChromeTranslator(job);
			case 'nano':
				return prepareNano(job.pageUrl, job.targetLanguage, signal, incognito);
			case 'local':
				return withSeriesContext(
					locateSeries(job.pageUrl),
					job.targetLanguage,
					await this.prepareLocalTranslator(job, report),
					incognito
				);
			case 'api':
				return withSeriesContext(
					locateSeries(job.pageUrl),
					job.targetLanguage,
					await this.prepareApiTranslator(signal),
					incognito
				);
			default: {
				const _exhaustive: never = job.translator;
				return _exhaustive;
			}
		}
	}

	private async prepareChromeTranslator(job: TranslatingJob): Promise<TextTranslator> {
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
		const translate = chrome?.translate ?? translateWithChrome;
		const page = async (texts: readonly string[]) =>
			translateWithTerms({
				texts,
				terms: await pageTerms(job, texts),
				translate: (protectedTexts) => translate(protectedTexts, job.targetLanguage)
			});
		return {
			page,
			bubble: async ({ texts, index }) => {
				const [translation = ''] = await page([texts[index] ?? '']);
				return translation;
			}
		};
	}

	private async prepareLocalTranslator(
		job: TranslatingJob,
		report: ReportProgress
	): Promise<PageTranslator> {
		const model = findLocalModel(job.localModel);
		if (!model)
			throw new JobFailure('local-model-missing', `Unknown local model ${job.localModel}.`);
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
		report({ kind: 'stage', stage: 'load-translator' });
		const translator = await this.localTranslator(model, libraryUrl, report);
		return {
			translatePage: async (request) =>
				translator.translatePage({
					...request,
					context: withoutPage(request.context, request.texts),
					terms: await pageTerms(job, request.texts),
					notes: job.notes
				}),
			translateBubble: async (request) =>
				translator.translateBubble({
					...request,
					terms: await pageTerms(job, request.texts),
					notes: job.notes
				})
		};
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

	private localTranslator(
		model: LocalModel,
		libraryUrl: string,
		report: ReportProgress
	): Promise<LocalTranslator> {
		if (this.local?.modelId !== model.id) {
			const previous = this.local?.translator;
			void previous?.then((translator) => translator.unload()).catch(() => undefined);
			const translator = LocalTranslator.load(model, libraryUrl, {
				onProgress: (progress) => report({ kind: 'download', progress })
			});
			this.local = { modelId: model.id, translator };
			translator.catch(() => {
				if (this.local?.translator === translator) this.local = undefined;
			});
		}
		return this.local.translator;
	}
}
