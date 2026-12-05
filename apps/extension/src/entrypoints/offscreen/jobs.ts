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
	MODEL_LIBRARY_DIR,
	modelSize,
	PipelineModels,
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
import { bytesToBase64 } from '@/lib/base64';
import type {
	EncodedPatch,
	JobError,
	JobErrorCode,
	JobProgress,
	JobResult,
	TranslateJob
} from '@/lib/messages';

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

const models = new PipelineModels();
let local: { modelId: string; translator: Promise<LocalTranslator> } | undefined;

function localTranslator(model: LocalModel, report: Report): Promise<LocalTranslator> {
	if (local?.modelId !== model.id) {
		const previous = local?.translator;
		void previous?.then((translator) => translator.unload()).catch(() => undefined);
		const libraryUrl = new URL(`/${MODEL_LIBRARY_DIR}/${model.library.file}`, location.origin).href;
		const translator = LocalTranslator.load(model, libraryUrl, (progress) =>
			report({ kind: 'download', model: model.id, progress })
		);
		local = { modelId: model.id, translator };
		translator.catch(() => {
			if (local?.translator === translator) local = undefined;
		});
	}
	return local.translator;
}

/** Checks that the chosen translator can run before any model works on the image. */
async function prepareTranslator(job: TranslateJob, report: Report): Promise<PageTranslate> {
	if (job.translator === 'chrome') {
		const availability = await chromeTranslatorAvailability(job.targetLanguage);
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
		return (texts) => translateWithChrome(texts, job.targetLanguage);
	}

	const model = findLocalModel(job.localModel);
	if (!model) throw new JobFailure('local-model-missing', `Unknown local model ${job.localModel}.`);
	if ((await detectExecutionProvider()) !== 'webgpu')
		throw new JobFailure(
			'webgpu-required',
			"The local model needs WebGPU, which this browser does not offer. Choose Chrome's translator in Yomi's settings."
		);
	if ((await downloadedBytes(model)) < modelSize(model)) {
		throw new JobFailure('local-model-missing', `Download ${model.name} in Yomi's settings first.`);
	}
	report({ kind: 'stage', stage: 'load-translator' });
	const translator = await localTranslator(model, report);
	return async (texts) => {
		const location = locateSeries(job.pageUrl);
		const context = contextFor(await getSeriesContext(location.series), location);
		const answer = await translator.translatePage({ texts, target: job.targetLanguage, context });
		const lines = texts.map((source, index) => ({
			source,
			translation: answer.translations[index] ?? ''
		}));
		await putSeriesContext(recordPage(context, lines, answer.refresh));
		return answer.translations;
	};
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

/** Steps 0 to 5 for one image, or, for a cached page, only the text removal under its boxes. */
export async function runJob(job: TranslateJob, report: Report): Promise<JobResult> {
	const onEvent = reportPipeline(report);
	const cached = job.force ? undefined : await getCachedPage(job.imageUrl, job.targetLanguage);
	if (cached) {
		const page = { width: cached.width, height: cached.height, regions: cached.regions };
		return withImage(job.imageUrl, async (image) => {
			report({ kind: 'stage', stage: 'repaint' });
			const patches = await cleanPage(image, page.regions, models, onEvent);
			return { page, patches: await Promise.all(patches.map(encodePatch)), fromCache: true };
		});
	}
	const translate = await prepareTranslator(job, report);
	return withImage(job.imageUrl, async (image) => {
		const { page, patches } = await translateImage({ image, models, translate, onEvent });
		await putCachedPage({
			...page,
			imageUrl: job.imageUrl,
			target: job.targetLanguage,
			savedAt: Date.now()
		});
		return { page, patches: await Promise.all(patches.map(encodePatch)), fromCache: false };
	});
}
