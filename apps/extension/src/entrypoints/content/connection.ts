import type { ReaderHost } from '@yomi/reader';
import {
	isFinal,
	TRANSLATORS,
	type JobUpdate,
	type TranslateJob,
	type TranslatorKind
} from '@yomi/reader/job';
import type { Browser } from 'wxt/browser';
import {
	ensureOffscreen,
	openSettings,
	PAGE_PORT,
	type PageRequest,
	type PageResponse
} from '@/lib/messages';
import { saveSettings } from '@/lib/settings';

type Listener = (update: JobUpdate) => void;

/** Runs the tab's jobs in the offscreen document, over a port opened on the first job and reopened after a restart. */
export class OffscreenConnection implements ReaderHost {
	readonly fontUrl = browser.runtime.getURL('/fonts/comic-neue-bold.woff2');
	readonly translators = TRANSLATORS;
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

	openSettings(): void {
		void openSettings();
	}

	chooseTranslator(translator: TranslatorKind): void {
		void saveSettings({ translator }).then(openSettings);
	}

	private connect(): Promise<Browser.runtime.Port> {
		this.port ??= (async () => {
			await ensureOffscreen();
			const port = browser.runtime.connect({ name: PAGE_PORT });
			port.onMessage.addListener((response: PageResponse) => {
				this.listeners.get(response.jobId)?.(response);
				if (isFinal(response)) this.listeners.delete(response.jobId);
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
