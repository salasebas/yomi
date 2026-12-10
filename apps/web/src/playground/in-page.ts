import { chromeTranslatorAvailability, translateWithChrome } from '@yomi/engine';
import { Reader, ReaderLayer, type ReaderHost, type ReaderSettings } from '@yomi/reader';
import {
	isFinal,
	type ChapterJob,
	type ChapterUpdate,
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

class InPageHost implements ReaderHost {
	readonly fontUrl = '/fonts/comic-neue-bold.woff2';
	readonly translators = PLAYGROUND_TRANSLATORS;
	private readonly jobs = new Map<string, (update: JobUpdate) => void>();
	private readonly chapters = new Map<string, (update: ChapterUpdate) => void>();
	private worker?: Worker;

	constructor(
		readonly openSettings: () => void,
		readonly chooseTranslator: (translator: TranslatorKind) => void
	) {}

	translate(jobId: string, job: TranslateJob, listener: (update: JobUpdate) => void): void {
		this.jobs.set(jobId, listener);
		listener({ kind: 'progress', progress: { kind: 'queued' } });
		this.post({ kind: 'run', jobId, job });
	}

	prepareChapter(jobId: string, job: ChapterJob, listener: (update: ChapterUpdate) => void): void {
		this.chapters.set(jobId, listener);
		listener({ kind: 'progress', progress: { kind: 'queued' } });
		this.post({ kind: 'prepare-chapter', jobId, job });
	}

	cancel(jobId: string): void {
		if (this.jobs.delete(jobId) || this.chapters.delete(jobId)) {
			this.worker?.postMessage({ kind: 'cancel', jobId } satisfies TranslationRequest);
		}
	}

	stop(): void {
		this.worker?.terminate();
		this.worker = undefined;
		this.jobs.clear();
		this.chapters.clear();
	}

	private post(request: TranslationRequest): void {
		try {
			const worker = (this.worker ??= this.startWorker());
			worker.postMessage(request);
		} catch (error) {
			this.failJobs(error instanceof Error ? error.message : String(error));
		}
	}

	private startWorker(): Worker {
		const worker = new Worker(new URL('./translation-worker.ts', import.meta.url), {
			type: 'module'
		});
		worker.onmessage = ({ data, ports }: MessageEvent<TranslationEvent>) => {
			if (data.kind === 'job') {
				const listener = this.jobs.get(data.jobId);
				if (isFinal(data.update)) this.jobs.delete(data.jobId);
				listener?.(data.update);
				return;
			}
			if (data.kind === 'chapter') {
				const listener = this.chapters.get(data.jobId);
				if (isFinal(data.update)) this.chapters.delete(data.jobId);
				listener?.(data.update);
				return;
			}
			const port = ports[0];
			if (port) void replyToChromeRequest(data, port);
		};
		worker.onerror = (event) => {
			if (this.worker === worker) this.failJobs(event.message || 'The translation worker stopped.');
		};
		return worker;
	}

	private failJobs(message: string): void {
		const listeners = [...this.jobs.values(), ...this.chapters.values()];
		this.stop();
		for (const listener of listeners)
			listener({ kind: 'failed', error: { code: 'failed', message } });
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
