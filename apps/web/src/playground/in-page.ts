import { chromeTranslatorAvailability, translateWithChrome } from '@yomi/engine';
import { Reader, ReaderLayer, type ReaderHost, type ReaderSettings } from '@yomi/reader';
import {
	isFinal,
	type ComposeRequest,
	type JobUpdate,
	type TranslateJob,
	type TranslatorKind
} from '@yomi/reader/job';
import { mount, unmount } from 'svelte';
import { PLAYGROUND_TRANSLATORS } from './in-page-preferences';
import type {
	ChromeReply,
	ChromeRequest,
	ChromeResult,
	TranslationEvent,
	TranslationRequest
} from './translation-messages';

async function replyToChromeRequest(request: ChromeRequest, port: MessagePort): Promise<void> {
	let reply: ChromeReply<ChromeResult[ChromeRequest['kind']]>;
	try {
		const value =
			request.kind === 'chrome-availability'
				? await chromeTranslatorAvailability(request.target)
				: await translateWithChrome(request.texts, request.target);
		reply = { kind: 'done', value };
	} catch (error) {
		reply = { kind: 'failed', message: error instanceof Error ? error.message : String(error) };
	}
	port.postMessage(reply);
	port.close();
}

interface Composition {
	resolve(png: Blob): void;
	reject(error: Error): void;
}

class InPageHost implements ReaderHost {
	readonly fontUrl = '/fonts/comic-neue-bold.woff2';
	readonly translators = PLAYGROUND_TRANSLATORS;
	private readonly jobs = new Map<string, (update: JobUpdate) => void>();
	private readonly compositions = new Map<string, Composition>();
	private worker?: Worker;

	constructor(
		readonly openSettings: () => void,
		readonly chooseTranslator: (translator: TranslatorKind) => void
	) {}

	translate(jobId: string, job: TranslateJob, listener: (update: JobUpdate) => void): void {
		this.jobs.set(jobId, listener);
		listener({ kind: 'progress', progress: { kind: 'queued' } });
		try {
			const worker = (this.worker ??= this.startWorker());
			worker.postMessage({ kind: 'run', jobId, job } satisfies TranslationRequest);
		} catch (error) {
			this.failJobs(error instanceof Error ? error.message : String(error));
		}
	}

	cancel(jobId: string): void {
		if (this.jobs.delete(jobId)) {
			this.worker?.postMessage({ kind: 'cancel', jobId } satisfies TranslationRequest);
		}
	}

	compose(request: ComposeRequest): Promise<Blob> {
		const requestId = crypto.randomUUID();
		return new Promise((resolve, reject) => {
			this.compositions.set(requestId, { resolve, reject });
			try {
				const worker = (this.worker ??= this.startWorker());
				worker.postMessage({ kind: 'compose', requestId, request } satisfies TranslationRequest);
			} catch (error) {
				this.failJobs(error instanceof Error ? error.message : String(error));
			}
		});
	}

	stop(): void {
		this.worker?.terminate();
		this.worker = undefined;
		this.jobs.clear();
		this.compositions.clear();
	}

	private startWorker(): Worker {
		const worker = new Worker(new URL('./translation-worker.ts', import.meta.url), {
			type: 'module'
		});
		worker.onmessage = ({ data, ports }: MessageEvent<TranslationEvent>) => {
			switch (data.kind) {
				case 'job': {
					const listener = this.jobs.get(data.jobId);
					if (isFinal(data.update)) this.jobs.delete(data.jobId);
					listener?.(data.update);
					return;
				}
				case 'composed':
					this.compositions.get(data.requestId)?.resolve(data.png);
					this.compositions.delete(data.requestId);
					return;
				case 'compose-failed':
					this.compositions.get(data.requestId)?.reject(new Error(data.message));
					this.compositions.delete(data.requestId);
					return;
				default: {
					const port = ports[0];
					if (port) void replyToChromeRequest(data, port);
				}
			}
		};
		worker.onerror = (event) => {
			if (this.worker === worker) this.failJobs(event.message || 'The translation worker stopped.');
		};
		return worker;
	}

	private failJobs(message: string): void {
		const listeners = [...this.jobs.values()];
		const compositions = [...this.compositions.values()];
		this.stop();
		for (const listener of listeners)
			listener({ kind: 'failed', error: { code: 'failed', message } });
		for (const composition of compositions) composition.reject(new Error(message));
	}
}

export interface InPageSession {
	readonly reader: Reader;
	stop(): void;
}

/** Starts a reader on this page, with its translations drawn in a layer at the document's origin. */
export function startInPageReader(
	settings: ReaderSettings,
	openSettings: () => void,
	chooseTranslator: (translator: TranslatorKind) => void
): InPageSession {
	const host = new InPageHost(openSettings, chooseTranslator);
	const reader = new Reader(host, settings);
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
			host.stop();
			void unmount(layer);
			target.remove();
		}
	};
}
