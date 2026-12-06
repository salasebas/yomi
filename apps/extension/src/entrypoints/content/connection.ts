import type { ReaderHost, TabCapture } from '@yomi/reader';
import type { JobUpdate, TranslateJob } from '@yomi/reader/job';
import type { Browser } from 'wxt/browser';
import {
	captureTab,
	ensureOffscreen,
	openSettings,
	PAGE_PORT,
	type PageRequest,
	type PageResponse
} from '@/lib/messages';

type Listener = (update: JobUpdate) => void;

/** Runs the tab's jobs in the offscreen document, over a port opened on the first job and reopened after a restart. */
export class OffscreenConnection implements ReaderHost {
	readonly fontUrl = browser.runtime.getURL('/fonts/comic-neue-bold.woff2');
	private port?: Promise<Browser.runtime.Port>;
	private readonly listeners = new Map<string, Listener>();

	translate(jobId: string, job: TranslateJob, listener: Listener): void {
		this.listeners.set(jobId, listener);
		this.connect().then(
			(port) => {
				if (this.listeners.has(jobId)) {
					port.postMessage({ kind: 'translate', jobId, job } satisfies PageRequest);
				}
			},
			(error: unknown) => {
				if (this.listeners.delete(jobId)) {
					listener({ kind: 'failed', error: { code: 'failed', message: String(error) } });
				}
			}
		);
	}

	disconnect(): void {
		this.listeners.clear();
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

	openSettings(): void {
		void openSettings();
	}

	private connect(): Promise<Browser.runtime.Port> {
		this.port ??= (async () => {
			await ensureOffscreen();
			const port = browser.runtime.connect({ name: PAGE_PORT });
			port.onMessage.addListener((response: PageResponse) => {
				this.listeners.get(response.jobId)?.(response);
				if (response.kind !== 'progress') this.listeners.delete(response.jobId);
			});
			port.onDisconnect.addListener(() => {
				this.port = undefined;
				for (const listener of this.listeners.values()) {
					listener({
						kind: 'failed',
						error: { code: 'failed', message: 'Yomi restarted. Try again.' }
					});
				}
				this.listeners.clear();
			});
			return port;
		})();
		this.port.catch(() => (this.port = undefined));
		return this.port;
	}
}
