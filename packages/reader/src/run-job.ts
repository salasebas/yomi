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
	termsForPage,
	translateWithTerms,
	translateImage,
	translateWithChrome,
	withSeriesContext,
	withoutPage,
	type ApiConnection,
	type LocalModel,
	type LocalModelReply,
	type ModelLibrary,
	type PageTranslate,
	type PageTranslator,
	type Size,
	type TranslatedBubble,
	type TranslationProvenance,
	type Patch
} from '@yomi/engine';
import { bytesToBase64 } from './base64';
import type {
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
	/** One notification per local model answer, including a rejected first attempt. */
	readonly onLocalReply?: (reply: LocalModelReply) => void;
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

async function encodePatch(patch: Patch): Promise<EncodedPatch> {
	const canvas = new OffscreenCanvas(patch.pixels.width, patch.pixels.height);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('2D canvas is unavailable');
	context.putImageData(patch.pixels, 0, 0);
	const blob = await canvas.convertToBlob({ type: 'image/png' });
	return { box: patch.box, png: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) };
}

function pageEncoder({ width, height }: Size, report: Report) {
	const encodings = new Map<Patch, Promise<EncodedPatch>>();
	const encode = (patch: Patch) => {
		let encoding = encodings.get(patch);
		if (!encoding) {
			encoding = encodePatch(patch);
			encodings.set(patch, encoding);
		}
		return encoding;
	};
	let bubblesSent = Promise.resolve();
	return {
		onBubble({ index, region, patches }: TranslatedBubble) {
			bubblesSent = bubblesSent.then(async () =>
				report({
					kind: 'bubble',
					bubble: { index, width, height, region, patches: await Promise.all(patches.map(encode)) }
				})
			);
		},
		async finish(patches: readonly Patch[]) {
			const encoded = await Promise.all(patches.map(encode));
			await bubblesSent;
			return encoded;
		}
	};
}

async function withImage<T>(url: string, use: (image: ImageBitmap) => Promise<T>): Promise<T> {
	const start = performance.now();
	const image = await fetchImage(url);
	performance.measure('yomi:image', { start });
	try {
		return await use(image);
	} finally {
		image.close();
	}
}

type TranslatorSettings = Pick<
	TranslateJob,
	'translator' | 'targetLanguage' | 'pageUrl' | 'localModel' | 'notes'
>;

async function pageTerms(job: TranslatorSettings, texts: readonly string[]) {
	return termsForPage({
		terms: await listGlossaryTerms(),
		texts,
		site: new URL(job.pageUrl).hostname
	});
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
	run(job: TranslateJob, report: Report, options: RunOptions): Promise<JobResult> {
		const submitted = performance.now();
		const turn = this.queue.then(() => {
			options.signal?.throwIfAborted();
			performance.measure('yomi:queue', { start: submitted });
			return this.runNow(job, report, options);
		});
		this.queue = turn.catch(() => undefined);
		return turn;
	}

	/**
	 * Steps 0 to 5 for one image, or, for a cached page, only the text removal under its boxes. Each
	 * bubble the pipeline finishes early is reported before the result.
	 */
	private async runNow(
		job: TranslateJob,
		report: Report,
		{ signal, incognito }: RunOptions
	): Promise<JobResult> {
		const reportProgress: ReportProgress = (progress) => report({ kind: 'progress', progress });
		await forgetExpired(job.resultLifetime, Date.now());
		const lookup = performance.now();
		const key = job.cache === 'off' ? undefined : await imageKey(job.imageUrl);
		const cached =
			key === undefined || job.cache === 'refresh'
				? undefined
				: await getCachedPage(key, job.targetLanguage, job.bubblesOnly, job.pageUrl);
		if (job.cache === 'read') performance.measure('yomi:lookup', { start: lookup });
		if (cached) {
			const page = { width: cached.width, height: cached.height, regions: cached.regions };
			return withImage(job.imageUrl, async (image) => {
				const encoder = pageEncoder(page, report);
				const restoring: JobProgress = { kind: 'stage', stage: 'repaint' };
				reportProgress(restoring);
				const patches = await cleanPage({
					image,
					regions: page.regions,
					models: this.models,
					onEvent: (event) => {
						const complete =
							event.kind === 'download' && event.progress.loaded === event.progress.total;
						reportProgress(complete ? restoring : event);
					},
					onRegion: (index, patches) => {
						const region = page.regions[index];
						if (region) encoder.onBubble({ index, region, patches });
					}
				});
				return {
					page,
					patches: await encoder.finish(patches),
					fromCache: true,
					selected: job.translator,
					provenance: cached.provenance ?? null
				};
			});
		}
		const preparing = performance.now();
		let provenance: TranslationProvenance = { actual: 'none' };
		const translate = await this.prepareTranslator(
			job,
			reportProgress,
			{ signal, incognito },
			(result) => {
				provenance = result;
			}
		);
		performance.measure('yomi:prepare', { start: preparing });
		return withImage(job.imageUrl, async (image) => {
			const encoder = pageEncoder(image, report);
			const { page, patches } = await translateImage({
				image,
				models: this.models,
				translate,
				onEvent: reportProgress,
				bubblesOnly: job.bubblesOnly,
				onBubble: encoder.onBubble
			});
			if (!incognito && key !== undefined) {
				const saving = performance.now();
				await putCachedPage({
					...page,
					provenance,
					imageKey: key,
					bubblesOnly: job.bubblesOnly,
					target: job.targetLanguage,
					pageUrl: job.pageUrl,
					pageTitle: job.pageTitle,
					savedAt: Date.now()
				});
				performance.measure('yomi:save', { start: saving });
			}
			return {
				page,
				patches: await encoder.finish(patches),
				fromCache: false,
				selected: job.translator,
				provenance
			};
		});
	}

	/** Checks that the chosen translator can run before any model works on the image. */
	protected async prepareTranslator(
		job: TranslatorSettings,
		report: ReportProgress,
		{ signal, incognito }: RunOptions,
		onResult: (result: TranslationProvenance) => void
	): Promise<PageTranslate> {
		const timed =
			(
				source:
					| { actual: 'chrome' | 'local' }
					| { actual: 'api'; provider: ApiConnection['provider'] },
				translate: PageTranslate
			): PageTranslate =>
			async (texts, partial) => {
				const start = performance.now();
				const lines = await translate(texts, partial);
				onResult({ ...source, elapsedMs: performance.now() - start });
				return lines;
			};
		switch (job.translator) {
			case 'chrome':
				return timed({ actual: 'chrome' }, await this.prepareChromeTranslator(job));
			case 'nano':
				return prepareNano(job.pageUrl, job.targetLanguage, signal, incognito, onResult);
			case 'local':
				return timed(
					{ actual: 'local' },
					withSeriesContext(
						locateSeries(job.pageUrl),
						job.targetLanguage,
						await this.prepareLocalTranslator(job, report),
						incognito
					)
				);
			case 'api': {
				const api = await this.prepareApiTranslator(signal);
				return timed(
					{ actual: 'api', provider: api.provider },
					withSeriesContext(locateSeries(job.pageUrl), job.targetLanguage, api, incognito)
				);
			}
			default: {
				const _exhaustive: never = job.translator;
				return _exhaustive;
			}
		}
	}

	private async prepareChromeTranslator(job: TranslatorSettings): Promise<PageTranslate> {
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
		return async (texts, onTranslation) => {
			const translations = await translateWithTerms({
				texts,
				terms: await pageTerms(job, texts),
				translate: (protectedTexts) => translate(protectedTexts, job.targetLanguage)
			});
			const first = translations[0];
			if (first && texts.length > 1 && translations.length === texts.length)
				onTranslation(0, first);
			return translations;
		};
	}

	private async prepareLocalTranslator(
		job: TranslatorSettings,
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
				})
		};
	}

	private async prepareApiTranslator(signal?: AbortSignal): Promise<ApiTranslator> {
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
				onReply: this.options.onLocalReply,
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
