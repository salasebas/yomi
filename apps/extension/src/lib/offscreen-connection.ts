import type { TranslatedPage } from '@yomi/engine';
import type { ReaderHost, TabCapture } from '@yomi/reader';
import { base64ToBytes } from '@yomi/reader/base64';
import {
	isFinal,
	TRANSLATORS,
	type ComposeRequest,
	type JobUpdate,
	type TranslateJob,
	type TranslatorKind
} from '@yomi/reader/job';
import type { Browser } from 'wxt/browser';
import { z } from 'zod';
import {
	captureTab,
	ensureOffscreen,
	openSettings,
	PAGE_PORT,
	PageRequest,
	OpenTermForm,
	type PageResponse
} from '@/lib/messages';
import { letteringFontUrl } from '@/lib/lettering-fonts';
import { saveSettings } from '@/lib/settings';

type Listener = (update: JobUpdate) => void;

interface Composition {
	readonly chunks: BlobPart[];
	resolve(png: Blob): void;
	reject(error: Error): void;
}

const RESTARTED = 'Yomi restarted. Try again.';

/** Runs a page's jobs in the offscreen document, over a port opened on the first job and reopened after a restart. */
export class OffscreenConnection implements ReaderHost {
	readonly fontUrl = letteringFontUrl;
	readonly translators = TRANSLATORS.filter((kind) => kind !== 'nano');
	private port?: Promise<Browser.runtime.Port>;
	private readonly listeners = new Map<string, Listener>();
	private readonly compositions = new Map<string, Composition>();

	/** @param site The hostname the form for a new term offers to keep it to, or empty for none. */
	constructor(private readonly site: string) {}

	translate(jobId: string, job: TranslateJob, listener: Listener): void {
		const request = PageRequest.safeParse({ kind: 'translate', jobId, job });
		if (!request.success) {
			listener({
				kind: 'failed',
				error: { code: 'failed', message: z.prettifyError(request.error) }
			});
			return;
		}
		this.listeners.set(jobId, listener);
		this.connect()
			.then((port) => {
				if (this.listeners.has(jobId)) port.postMessage(request.data);
			})
			.catch((error: unknown) => {
				if (this.listeners.delete(jobId)) {
					listener({ kind: 'failed', error: { code: 'failed', message: String(error) } });
				}
			});
	}

	async compose(request: ComposeRequest): Promise<Blob> {
		const port = await this.connect();
		const requestId = crypto.randomUUID();
		return new Promise<Blob>((resolve, reject) => {
			this.compositions.set(requestId, { chunks: [], resolve, reject });
			port.postMessage({ kind: 'compose', requestId, request } satisfies PageRequest);
		}).finally(() => this.compositions.delete(requestId));
	}

	disconnect(): void {
		this.listeners.clear();
		for (const composition of this.compositions.values()) composition.reject(new Error(RESTARTED));
		this.compositions.clear();
		void this.port?.then(
			(port) => port.disconnect(),
			() => {}
		);
	}

	cancel(jobId: string): void {
		this.listeners.delete(jobId);
		void this.port?.then((port) =>
			port.postMessage({ kind: 'cancel', jobId } satisfies PageRequest)
		);
	}

	async captureTab(): Promise<TabCapture> {
		return {
			async frame() {
				const dataUrl = await captureTab();
				return createImageBitmap(await (await fetch(dataUrl)).blob());
			},
			stop() {}
		};
	}

	openTermForm(
		_node: HTMLElement,
		page: TranslatedPage,
		finish: (saved: boolean) => void
	): () => void {
		const id = crypto.randomUUID();
		let form: Browser.runtime.Port | undefined;
		const connect = (port: Browser.runtime.Port) => {
			if (
				port.name !== id ||
				!port.sender?.url?.startsWith(browser.runtime.getURL('/term.html') + '#')
			)
				return;
			browser.runtime.onConnect.removeListener(connect);
			form = port;
			port.onDisconnect.addListener(() => finish(false));
			port.onMessage.addListener((message) => {
				if (message === 'saved') finish(true);
			});
			port.postMessage({ page, site: this.site });
		};
		browser.runtime.onConnect.addListener(connect);
		void browser.runtime
			.sendMessage({ type: 'open-term-form', id } satisfies z.input<typeof OpenTermForm>)
			.then(
				(opened) => {
					if (!opened) finish(false);
				},
				() => finish(false)
			);
		return () => {
			browser.runtime.onConnect.removeListener(connect);
			form?.disconnect();
		};
	}

	openSettings(): void {
		void openSettings();
	}

	chooseTranslator(translator: TranslatorKind): void {
		void saveSettings({ translator }).then(openSettings);
	}

	private receive(response: PageResponse): void {
		switch (response.kind) {
			case 'png-chunk':
				this.compositions.get(response.requestId)?.chunks.push(base64ToBytes(response.bytes));
				return;
			case 'composed': {
				const composition = this.compositions.get(response.requestId);
				if (composition) composition.resolve(new Blob(composition.chunks, { type: 'image/png' }));
				return;
			}
			case 'compose-failed':
				this.compositions.get(response.requestId)?.reject(new Error(response.message));
				return;
			default:
				this.listeners.get(response.jobId)?.(response);
				if (isFinal(response)) this.listeners.delete(response.jobId);
		}
	}

	private connect(): Promise<Browser.runtime.Port> {
		this.port ??= (async () => {
			await ensureOffscreen();
			const port = browser.runtime.connect({ name: PAGE_PORT });
			port.onMessage.addListener((response: PageResponse) => this.receive(response));
			port.onDisconnect.addListener(() => {
				this.port = undefined;
				for (const listener of this.listeners.values()) {
					listener({ kind: 'failed', error: { code: 'failed', message: RESTARTED } });
				}
				this.listeners.clear();
				for (const composition of this.compositions.values()) {
					composition.reject(new Error(RESTARTED));
				}
				this.compositions.clear();
			});
			return port;
		})();
		this.port.catch(() => (this.port = undefined));
		return this.port;
	}
}
