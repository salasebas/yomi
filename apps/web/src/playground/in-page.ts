import { MODEL_LIBRARY_DIR, useOnnxRuntimeFiles } from '@yomi/engine';
import { Reader, ReaderLayer, type ReaderHost, type ReaderSettings } from '@yomi/reader';
import type { JobUpdate, TranslateJob } from '@yomi/reader/job';
import { JobRunner, toJobError } from '@yomi/reader/run-job';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { mount, unmount } from 'svelte';

useOnnxRuntimeFiles({ mjs: ortMjs, wasm: ortWasm });

const runner = new JobRunner({
	modelLibraryUrl: (model) =>
		new URL(`/${MODEL_LIBRARY_DIR}/${model.library.file}`, location.origin).href
});

/** Runs each job in this page, where the extension would run it in its offscreen document. */
class InPageHost implements ReaderHost {
	readonly fontUrl = '/fonts/comic-neue-bold.woff2';
	private readonly jobs = new Map<string, AbortController>();

	constructor(readonly openSettings: () => void) {}

	translate(jobId: string, job: TranslateJob, listener: (update: JobUpdate) => void): void {
		const controller = new AbortController();
		this.jobs.set(jobId, controller);
		listener({ kind: 'progress', progress: { kind: 'queued' } });
		runner
			.run(job, (progress) => listener({ kind: 'progress', progress }), controller.signal)
			.then(
				(result) => listener({ kind: 'done', result }),
				(error: unknown) => {
					if (controller.signal.aborted) return;
					console.error('Yomi job failed', { imageUrl: job.imageUrl, error });
					listener({ kind: 'failed', error: toJobError(error) });
				}
			)
			.finally(() => this.jobs.delete(jobId));
	}

	cancel(jobId: string): void {
		this.jobs.get(jobId)?.abort();
	}
}

export interface InPageSession {
	readonly reader: Reader;
	stop(): void;
}

/** Starts a reader on this page, with its translations drawn in a layer at the document's origin. */
export function startInPageReader(
	settings: ReaderSettings,
	openSettings: () => void
): InPageSession {
	const reader = new Reader(new InPageHost(openSettings), settings);
	const target = document.createElement('div');
	target.className = 'absolute inset-s-0 inset-bs-0 z-0';
	target.dataset.yomiInPage = '';
	document.body.append(target);
	const layer = mount(ReaderLayer, { target, props: { reader } });
	const stopReader = reader.start();
	return {
		reader,
		stop() {
			stopReader();
			void unmount(layer);
			target.remove();
		}
	};
}
