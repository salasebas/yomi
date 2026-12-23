import {
	chromeTranslatorAvailability,
	putGlossaryTerms,
	translateWithChrome,
	type GlossaryTerm,
	type TranslatedPage
} from '@yomi/engine';
import {
	Reader,
	TermForm,
	type ReaderHost,
	type ReaderSettings,
	type TabCapture
} from '@yomi/reader';
import {
	isFinal,
	type ComposeRequest,
	type Job,
	type JobUpdate,
	type TranslatorKind
} from '@yomi/reader/job';
import { mount, unmount } from 'svelte';
import InPageLayer from '../components/playground/InPageLayer.svelte';
import { PLAYGROUND_TRANSLATORS } from './in-page-preferences';
import { letteringFontUrl } from './lettering-fonts';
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

/** Tab capture sends a frame only when the tab repaints, so a still tab sends none. */
const FRAME_WAIT_MS = 500;

function nextVideoFrame(video: HTMLVideoElement): Promise<void> {
	return new Promise((resolve) => {
		const timeout = setTimeout(resolve, FRAME_WAIT_MS);
		video.requestVideoFrameCallback(() => {
			clearTimeout(timeout);
			resolve();
		});
	});
}

/**
 * Chrome offers the current tab first with `preferCurrentTab`, which TypeScript's DOM types do not
 * list. https://developer.chrome.com/docs/web-platform/screen-sharing-controls#preferCurrentTab
 */
interface ThisTabCaptureOptions extends DisplayMediaStreamOptions {
	readonly preferCurrentTab: boolean;
}

const THIS_TAB: ThisTabCaptureOptions = {
	video: { displaySurface: 'browser' },
	audio: false,
	preferCurrentTab: true
};

/** A page cannot capture itself without asking: the browser asks the user to share this tab. */
async function captureThisTab(): Promise<TabCapture> {
	const stream = await navigator.mediaDevices.getDisplayMedia(THIS_TAB);
	const video = document.createElement('video');
	video.muted = true;
	video.srcObject = stream;
	const stop = () => {
		for (const track of stream.getTracks()) track.stop();
		video.srcObject = null;
	};
	try {
		await video.play();
	} catch (error) {
		stop();
		throw error;
	}
	return {
		async frame() {
			await nextVideoFrame(video);
			return createImageBitmap(video);
		},
		stop
	};
}

class InPageHost implements ReaderHost {
	readonly fontUrl = letteringFontUrl;
	readonly translators = PLAYGROUND_TRANSLATORS;
	readonly captureTab = captureThisTab;
	private readonly jobs = new Map<string, (update: JobUpdate) => void>();
	private readonly compositions = new Map<string, Composition>();
	private worker?: Worker;

	constructor(
		readonly openSettings: () => void,
		readonly chooseTranslator: (translator: TranslatorKind) => void
	) {}

	openTermForm(
		node: HTMLElement,
		page: TranslatedPage,
		finish: (saved: boolean) => void
	): () => void {
		const form = mount(TermForm, {
			target: node,
			props: {
				page,
				site: location.hostname,
				onSave: async (term: GlossaryTerm) => {
					await putGlossaryTerms([term]);
					finish(true);
				},
				onCancel: () => finish(false)
			}
		});
		return () => void unmount(form);
	}

	run(jobId: string, job: Job, listener: (update: JobUpdate) => void): void {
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
	target.className = 'absolute inset-s-0 inset-bs-0 z-0 has-data-yomi-edit-layer:z-40';
	target.dataset.yomiInPage = '';
	document.body.append(target);
	const layer = mount(InPageLayer, { target, props: { reader } });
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
