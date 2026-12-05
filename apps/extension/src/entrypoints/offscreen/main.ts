import { downloadModel, LOCAL_MODELS, pipelineModels, useOnnxRuntimeFiles } from '@yomi/engine';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import type { Browser } from 'wxt/browser';
import {
	MODELS_PORT,
	ModelsRequest,
	PAGE_PORT,
	PageRequest,
	type ModelsResponse,
	type PageResponse
} from '@/lib/messages';
import { runJob, toJobError } from './jobs';

type Port = Browser.runtime.Port;

useOnnxRuntimeFiles({ mjs: ortMjs, wasm: ortWasm });

/** Images run one at a time: the models share one GPU and one WASM heap. */
let queue: Promise<void> = Promise.resolve();

function enqueue(task: () => Promise<void>): void {
	queue = queue.then(task, task);
}

function sender<T>(port: Port) {
	let connected = true;
	port.onDisconnect.addListener(() => (connected = false));
	return {
		get connected() {
			return connected;
		},
		send(message: T) {
			if (connected) port.postMessage(message);
		}
	};
}

function servePage(port: Port): void {
	const channel = sender<PageResponse>(port);
	const cancelled = new Set<string>();
	port.onMessage.addListener((raw: unknown) => {
		const request = PageRequest.safeParse(raw);
		if (!request.success) return;
		if (request.data.kind === 'cancel') {
			cancelled.add(request.data.jobId);
			return;
		}
		const { jobId, job } = request.data;
		channel.send({ kind: 'progress', jobId, progress: { kind: 'queued' } });
		enqueue(async () => {
			if (cancelled.has(jobId) || !channel.connected) return;
			try {
				const result = await runJob(job, (progress) =>
					channel.send({ kind: 'progress', jobId, progress })
				);
				channel.send({ kind: 'done', jobId, result });
			} catch (error) {
				console.error('Yomi job failed', { imageUrl: job.imageUrl, error });
				channel.send({ kind: 'failed', jobId, error: toJobError(error) });
			}
		});
	});
}

const ALL_MODELS = [...pipelineModels('webgpu'), ...pipelineModels('wasm'), ...LOCAL_MODELS];

function serveModels(port: Port): void {
	const channel = sender<ModelsResponse>(port);
	port.onMessage.addListener((raw: unknown) => {
		const request = ModelsRequest.safeParse(raw);
		if (!request.success) return;
		const { modelId } = request.data;
		const model = ALL_MODELS.find((candidate) => candidate.id === modelId);
		if (!model) {
			channel.send({ kind: 'failed', modelId, message: `Unknown model ${modelId}` });
			return;
		}
		downloadModel(model, {
			onProgress: (progress) => channel.send({ kind: 'progress', modelId, progress })
		}).then(
			() => channel.send({ kind: 'done', modelId }),
			(error: unknown) => channel.send({ kind: 'failed', modelId, message: String(error) })
		);
	});
}

browser.runtime.onConnect.addListener((port) => {
	if (port.name === PAGE_PORT) servePage(port);
	if (port.name === MODELS_PORT) serveModels(port);
});
