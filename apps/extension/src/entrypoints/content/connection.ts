import type { Browser } from 'wxt/browser';
import {
	ensureOffscreen,
	PAGE_PORT,
	type PageRequest,
	type PageResponse,
	type TranslateJob
} from '@/lib/messages';

type Listener = (response: PageResponse) => void;

/** The tab's port to the offscreen document, opened on the first job and reopened after a restart. */
export class OffscreenConnection {
	private port?: Promise<Browser.runtime.Port>;
	private readonly listeners = new Map<string, Listener>();

	async translate(jobId: string, job: TranslateJob, listener: Listener): Promise<void> {
		this.listeners.set(jobId, listener);
		try {
			(await this.connect()).postMessage({ kind: 'translate', jobId, job } satisfies PageRequest);
		} catch (error) {
			this.listeners.delete(jobId);
			listener({ kind: 'failed', jobId, error: { code: 'failed', message: String(error) } });
		}
	}

	cancel(jobId: string): void {
		this.listeners.delete(jobId);
		void this.port?.then((port) =>
			port.postMessage({ kind: 'cancel', jobId } satisfies PageRequest)
		);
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
				for (const [jobId, listener] of this.listeners) {
					listener({
						kind: 'failed',
						jobId,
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
