import {
	downloadModel,
	LOCAL_MODELS,
	MODEL_LIBRARY_DIR,
	pipelineModels,
	putGlossaryTerms,
	runningDownloads,
	useOnnxRuntimeFiles,
	watchDownloads
} from '@yomi/engine';
import { JobRunner, toJobError } from '@yomi/reader/run-job';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import type { Browser } from 'wxt/browser';
import {
	MODELS_PORT,
	ModelsRequest,
	PAGE_PORT,
	PageRequest,
	SaveTerm,
	type ModelsResponse,
	type PageResponse,
	type SaveTermReply
} from '@/lib/messages';

type Port = Browser.runtime.Port;

useOnnxRuntimeFiles({ mjs: ortMjs, wasm: ortWasm });

const runner = new JobRunner({
	modelLibraryUrl: (model) =>
		new URL(`/${MODEL_LIBRARY_DIR}/${model.library.file}`, location.origin).href
});

function sender<T>(port: Port) {
	let connected = true;
	port.onDisconnect.addListener(() => (connected = false));
	return {
		send(message: T) {
			if (connected) port.postMessage(message);
		}
	};
}

function servePage(port: Port): void {
	const channel = sender<PageResponse>(port);
	const jobs = new Map<string, AbortController>();
	port.onDisconnect.addListener(() => {
		for (const controller of jobs.values()) controller.abort();
	});
	port.onMessage.addListener((raw: unknown) => {
		const request = PageRequest.safeParse(raw);
		if (!request.success) return;
		if (request.data.kind === 'cancel') {
			jobs.get(request.data.jobId)?.abort();
			return;
		}
		const { jobId, job } = request.data;
		const controller = new AbortController();
		jobs.set(jobId, controller);
		channel.send({ kind: 'progress', jobId, progress: { kind: 'queued' } });
		runner
			.run(
				job,
				(progress) => channel.send({ kind: 'progress', jobId, progress }),
				controller.signal
			)
			.then(
				(result) => channel.send({ kind: 'done', jobId, result }),
				(error: unknown) => {
					if (controller.signal.aborted) return;
					console.error('Yomi job failed', { imageUrl: job.imageUrl, error });
					channel.send({ kind: 'failed', jobId, error: toJobError(error) });
				}
			)
			.finally(() => jobs.delete(jobId));
	});
}

const ALL_MODELS = [...pipelineModels('webgpu'), ...pipelineModels('wasm'), ...LOCAL_MODELS];

/** A download reports every network chunk; a page redraws its progress bar at most this often. */
const PROGRESS_INTERVAL_MS = 100;

function serveModels(port: Port): void {
	const channel = sender<ModelsResponse>(port);
	channel.send({ kind: 'snapshot', downloads: runningDownloads() });
	const sentAt = new Map<string, number>();
	const unwatch = watchDownloads((event) => {
		if (event.kind === 'progress') {
			const now = performance.now();
			if (now - (sentAt.get(event.modelId) ?? -Infinity) < PROGRESS_INTERVAL_MS) return;
			sentAt.set(event.modelId, now);
		}
		channel.send(event);
	});
	port.onDisconnect.addListener(unwatch);
	port.onMessage.addListener((raw: unknown) => {
		const request = ModelsRequest.safeParse(raw);
		if (!request.success) return;
		const { modelId } = request.data;
		const model = ALL_MODELS.find((candidate) => candidate.id === modelId);
		if (!model) {
			channel.send({ kind: 'failed', modelId, message: `Unknown model ${modelId}` });
			return;
		}
		downloadModel(model).catch((error: unknown) =>
			console.error('Yomi model download failed', { modelId, error })
		);
	});
}

browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
	const request = SaveTerm.safeParse(message);
	if (!request.success) return;
	putGlossaryTerms([request.data.term]).then(
		() => sendResponse({ kind: 'saved' } satisfies SaveTermReply),
		(error: unknown) =>
			sendResponse({ kind: 'failed', message: String(error) } satisfies SaveTermReply)
	);
	return true;
});

browser.runtime.onConnect.addListener((port) => {
	if (port.name === PAGE_PORT) servePage(port);
	if (port.name === MODELS_PORT) serveModels(port);
});
