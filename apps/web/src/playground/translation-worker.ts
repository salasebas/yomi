/// <reference lib="webworker" />

import {
	deleteUnlistedModelFiles,
	modelLibraryPath,
	useOnnxRuntimeFiles,
	type ModelLibrary
} from '@yomi/engine';
import type { ChapterUpdate, JobUpdate } from '@yomi/reader/job';
import { JobRunner, toJobError } from '@yomi/reader/run-job';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import type {
	ChromeReply,
	ChromeRequest,
	ChromeResult,
	TranslationEvent,
	TranslationRequest
} from './translation-messages';

declare const self: DedicatedWorkerGlobalScope;

const modelLibraryUrl = (library: ModelLibrary) =>
	new URL(`/${modelLibraryPath(library)}`, location.origin).href;

useOnnxRuntimeFiles({ mjs: ortMjs, wasm: ortWasm });
deleteUnlistedModelFiles(modelLibraryUrl).catch((error: unknown) =>
	console.error('Yomi could not delete unlisted model files', { error })
);

function askPage<Kind extends ChromeRequest['kind']>(
	request: ChromeRequest & { kind: Kind }
): Promise<ChromeResult[Kind]> {
	const { port1, port2 } = new MessageChannel();
	return new Promise((resolve, reject) => {
		port1.onmessage = ({ data }: MessageEvent<ChromeReply<ChromeResult[Kind]>>) => {
			port1.close();
			if (data.kind === 'done') resolve(data.value);
			else reject(new Error(data.message));
		};
		self.postMessage(request, [port2]);
	});
}

const runner = new JobRunner({
	modelLibraryUrl,
	chromeTranslator: {
		availability: (target) => askPage({ kind: 'chrome-availability', target }),
		translate: (texts, target) => askPage({ kind: 'chrome-translate', texts, target })
	}
});
const jobs = new Map<string, AbortController>();

self.onmessage = ({ data }: MessageEvent<TranslationRequest>) => {
	if (data.kind === 'cancel') {
		jobs.get(data.jobId)?.abort();
		return;
	}
	const { jobId } = data;
	const controller = new AbortController();
	jobs.set(jobId, controller);
	if (data.kind === 'prepare-chapter') {
		const { job } = data;
		const report = (update: ChapterUpdate) => {
			if (!controller.signal.aborted) {
				self.postMessage({ kind: 'chapter', jobId, update } satisfies TranslationEvent);
			}
		};
		void runner
			.prepareChapter(job, (progress) => report({ kind: 'progress', progress }), controller.signal)
			.then(
				(result) => report({ kind: 'done', result }),
				(error: unknown) => {
					if (controller.signal.aborted) return;
					console.error('Yomi chapter preparation failed', { pageUrl: job.pageUrl, error });
					report({ kind: 'failed', error: toJobError(error) });
				}
			)
			.finally(() => jobs.delete(jobId));
		return;
	}
	const { job } = data;
	const report = (update: JobUpdate) => {
		if (!controller.signal.aborted) {
			self.postMessage({ kind: 'job', jobId, update } satisfies TranslationEvent);
		}
	};
	void runner
		.run(job, report, controller.signal)
		.then(
			(result) => report({ kind: 'done', result }),
			(error: unknown) => {
				if (controller.signal.aborted) return;
				console.error('Yomi job failed', { imageUrl: job.imageUrl, error });
				report({ kind: 'failed', error: toJobError(error) });
			}
		)
		.finally(() => jobs.delete(jobId));
};
