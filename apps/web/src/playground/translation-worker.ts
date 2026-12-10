/// <reference lib="webworker" />

import {
	deleteUnlistedModelFiles,
	modelLibraryPath,
	useOnnxRuntimeFiles,
	type ModelLibrary
} from '@yomi/engine';
import { composeTranslation } from '@yomi/reader/compose';
import type { ComposeRequest, JobUpdate } from '@yomi/reader/job';
import { JobRunner, toJobError } from '@yomi/reader/run-job';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { letteringFontUrl } from './lettering-fonts';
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
const letteringFonts = { fontUrl: letteringFontUrl, fonts: self.fonts };

function compose(requestId: string, request: ComposeRequest): void {
	composeTranslation(request, letteringFonts).then(
		(png) => self.postMessage({ kind: 'composed', requestId, png } satisfies TranslationEvent),
		(error: unknown) => {
			console.error('Yomi could not compose a translated image', {
				imageUrl: request.imageUrl,
				error
			});
			self.postMessage({
				kind: 'compose-failed',
				requestId,
				message: toJobError(error).message
			} satisfies TranslationEvent);
		}
	);
}

self.onmessage = ({ data }: MessageEvent<TranslationRequest>) => {
	if (data.kind === 'cancel') {
		jobs.get(data.jobId)?.abort();
		return;
	}
	if (data.kind === 'compose') {
		compose(data.requestId, data.request);
		return;
	}
	const { jobId, job } = data;
	const controller = new AbortController();
	jobs.set(jobId, controller);
	const report = (update: JobUpdate) => {
		if (!controller.signal.aborted) {
			self.postMessage({ kind: 'job', jobId, update } satisfies TranslationEvent);
		}
	};
	void runner
		.run(job, report, { signal: controller.signal, incognito: false })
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
