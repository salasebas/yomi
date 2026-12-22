import {
	ALL_MODELS,
	deleteUnlistedModelFiles,
	downloadModel,
	modelLibraryPath,
	putGlossaryTerms,
	runningDownloads,
	stopDownload,
	useOnnxRuntimeFiles,
	watchDownloads,
	type ModelLibrary
} from '@yomi/engine';
import { bytesToBase64 } from '@yomi/reader/base64';
import { composeTranslation } from '@yomi/reader/compose';
import type { ComposeRequest } from '@yomi/reader/job';
import { JobRunner, toJobError } from '@yomi/reader/run-job';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import type { Browser } from 'wxt/browser';
import {
	MODELS_PORT,
	ModelsRequest,
	PAGE_PORT,
	PageRequest,
	readApiConnection,
	SaveTerm,
	type ModelsResponse,
	type PageResponse,
	type SaveTermReply
} from '@/lib/messages';
import { ONNX_RUNTIME_MJS } from '@/lib/onnx-runtime-files';

type Port = Browser.runtime.Port;

const modelLibraryUrl = (library: ModelLibrary) =>
	new URL(`/${modelLibraryPath(library)}`, location.origin).href;

useOnnxRuntimeFiles({ mjs: new URL(`/${ONNX_RUNTIME_MJS}`, location.origin).href, wasm: ortWasm });
deleteUnlistedModelFiles(modelLibraryUrl).catch((error: unknown) =>
	console.error('Yomi could not delete unlisted model files', { error })
);

const runner = new JobRunner({ modelLibraryUrl, apiConnection: readApiConnection });

const letteringFont = {
	url: browser.runtime.getURL('/fonts/comic-neue-bold.woff2'),
	fonts: document.fonts
};

// Chrome limits each extension message to 64 MiB, including base64 and JSON overhead.
const PNG_CHUNK_BYTES = 3 * 1024 * 1024;

async function sendPng(
	request: ComposeRequest,
	requestId: string,
	send: (message: PageResponse) => void
): Promise<void> {
	const png = await composeTranslation(request, letteringFont);
	for (let offset = 0; offset < png.size; offset += PNG_CHUNK_BYTES) {
		const chunk = png.slice(offset, offset + PNG_CHUNK_BYTES);
		const bytes = bytesToBase64(new Uint8Array(await chunk.arrayBuffer()));
		send({ kind: 'png-chunk', requestId, bytes });
	}
	send({ kind: 'composed', requestId });
}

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
	const incognito = port.sender?.tab?.incognito === true;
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
		if (request.data.kind === 'compose') {
			const { requestId, request: compose } = request.data;
			sendPng(compose, requestId, channel.send).catch((error: unknown) => {
				console.error('Yomi could not compose a translated image', {
					imageUrl: compose.imageUrl,
					error
				});
				channel.send({ kind: 'compose-failed', requestId, message: toJobError(error).message });
			});
			return;
		}
		const { jobId, job } = request.data;
		const controller = new AbortController();
		jobs.set(jobId, controller);
		channel.send({ kind: 'progress', jobId, progress: { kind: 'queued' } });
		runner
			.run(job, (report) => channel.send({ ...report, jobId }), {
				signal: controller.signal,
				incognito
			})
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
		if (request.data.kind === 'stop') {
			stopDownload(modelId);
			return;
		}
		const model = ALL_MODELS.find((candidate) => candidate.id === modelId);
		if (!model) {
			channel.send({ kind: 'failed', modelId, message: `Unknown model ${modelId}` });
			return;
		}
		downloadModel(model).catch((error: unknown) => {
			if (error instanceof DOMException && error.name === 'AbortError') return;
			console.error('Yomi model download failed', { modelId, error });
		});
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
