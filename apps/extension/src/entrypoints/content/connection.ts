import type { ReaderHost } from '@yomi/reader';
import {
	isFinal,
	TRANSLATORS,
	type ChapterJob,
	type ChapterUpdate,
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
type ChapterListener = (update: ChapterUpdate) => void;
type Failure = Extract<JobUpdate | ChapterUpdate, { kind: 'failed' }>;

/** Runs the tab's jobs in the offscreen document, over a port opened on the first job and reopened after a restart. */
export class OffscreenConnection implements ReaderHost {
	readonly fontUrl = browser.runtime.getURL('/fonts/comic-neue-bold.woff2');
	readonly translators = TRANSLATORS;
	private port?: Promise<Browser.runtime.Port>;
	private readonly listeners = new Map<string, Listener>();
	private readonly chapterListeners = new Map<string, ChapterListener>();

	translate(jobId: string, job: TranslateJob, listener: Listener): void {
		this.listeners.set(jobId, listener);
		this.send(jobId, { kind: 'translate', jobId, job }, this.listeners, listener);
	}

	prepareChapter(jobId: string, job: ChapterJob, listener: ChapterListener): void {
		this.chapterListeners.set(jobId, listener);
		this.send(jobId, { kind: 'prepare-chapter', jobId, job }, this.chapterListeners, listener);
	}

	/**
	 * Posts `request` once the port is open, unless its job was cancelled meanwhile. A request the
	 * port cannot carry, such as a chapter of `data:` URLs past Chrome's 64 MiB message limit, fails
	 * its job.
	 */
	private send(
		jobId: string,
		request: PageRequest,
		listeners: Map<string, (failure: Failure) => void>,
		listener: (failure: Failure) => void
	): void {
		this.connect()
			.then((port) => {
				if (listeners.has(jobId)) port.postMessage(request);
			})
			.catch((error: unknown) => {
				if (listeners.delete(jobId)) {
					listener({ kind: 'failed', error: { code: 'failed', message: String(error) } });
				}
			});
	}

	disconnect(): void {
		this.listeners.clear();
		this.chapterListeners.clear();
		void this.port?.then(
			(port) => port.disconnect(),
			() => {}
		);
	}

	cancel(jobId: string): void {
		this.listeners.delete(jobId);
		this.chapterListeners.delete(jobId);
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
				if (response.kind === 'chapter') {
					this.chapterListeners.get(response.jobId)?.(response.update);
					if (isFinal(response.update)) this.chapterListeners.delete(response.jobId);
					return;
				}
				this.listeners.get(response.jobId)?.(response);
				if (isFinal(response)) this.listeners.delete(response.jobId);
			});
			port.onDisconnect.addListener(() => {
				this.port = undefined;
				const failure: Failure = {
					kind: 'failed',
					error: { code: 'failed', message: 'Yomi restarted. Try again.' }
				};
				for (const listener of [...this.listeners.values(), ...this.chapterListeners.values()]) {
					listener(failure);
				}
				this.listeners.clear();
				this.chapterListeners.clear();
			});
			return port;
		})();
		this.port.catch(() => (this.port = undefined));
		return this.port;
	}
}
