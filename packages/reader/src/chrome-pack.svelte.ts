import {
	chromeTranslatorAvailability,
	createChromeTranslator,
	downloadNano,
	nanoAvailability,
	type ChromeTranslatorAvailability,
	type DownloadProgress,
	type TargetLanguage
} from '@yomi/engine';

const POLL_MS = 1000;

function readProgress(key: string): number {
	try {
		return Number(localStorage.getItem(key));
	} catch (error) {
		console.warn('Yomi could not read the saved download progress', error);
		return 0;
	}
}

function saveProgress(key: string, progress: number | undefined): void {
	try {
		if (progress === undefined) localStorage.removeItem(key);
		else localStorage.setItem(key, String(progress));
	} catch {
		// The browser blocks storage, which `readProgress` already reported.
	}
}

/**
 * A model Chrome downloads and owns: Gemini Nano, or the language pack for one target language.
 * Create it while a component initializes; until the component goes away it follows a download and
 * asks Chrome again when the reader returns to the page, since another page can change the answer.
 * It joins a download that Chrome already runs, unless the reader canceled it here.
 */
export class ChromePack {
	/** `undefined` until Chrome answers. */
	availability = $state<ChromeTranslatorAvailability | undefined>();
	progress = $state<DownloadProgress | undefined>();
	error = $state<string | undefined>();
	private request = $state<AbortController>();
	/** The progress keys of the downloads this page no longer joins on its own. */
	private readonly declined = new Set<string>();

	constructor(
		private readonly kind: () => 'nano' | 'language',
		private readonly target: () => TargetLanguage
	) {
		$effect(() => {
			const language = target();
			const check = kind() === 'nano' ? nanoAvailability : chromeTranslatorAvailability;
			const active = this.request;
			if (active) return () => active.abort();

			let disposed = false;
			let checkFailed = false;
			let timer: ReturnType<typeof setTimeout> | undefined;
			const refresh = async (): Promise<void> => {
				clearTimeout(timer);
				try {
					const value = await check(language);
					if (disposed) return;
					if (checkFailed || value === 'available') this.error = undefined;
					checkFailed = false;
					this.availability = value;
					clearTimeout(timer);
					if (value === 'downloading') {
						if (this.declined.has(this.progressKey)) timer = setTimeout(refresh, POLL_MS);
						else void this.follow();
					} else if (value === 'available' || value === 'downloadable') {
						this.declined.delete(this.progressKey);
						saveProgress(this.progressKey, undefined);
					}
				} catch (cause) {
					if (disposed) return;
					checkFailed = true;
					this.error = cause instanceof Error ? cause.message : String(cause);
				}
			};
			void refresh();
			window.addEventListener('focus', refresh);
			return () => {
				disposed = true;
				window.removeEventListener('focus', refresh);
				clearTimeout(timer);
				this.error = undefined;
				this.availability = undefined;
			};
		});
	}

	/** This page asked Chrome for the download and follows it. */
	get requested(): boolean {
		return this.request !== undefined;
	}

	/** Starts the download, or joins the one Chrome runs. Chrome needs a click to start one. */
	async download(): Promise<void> {
		this.declined.delete(this.progressKey);
		await this.follow();
	}

	private get progressKey(): string {
		const kind = this.kind();
		return `yomi-chrome-download:${kind === 'nano' ? kind : this.target()}`;
	}

	private async follow(): Promise<void> {
		const controller = new AbortController();
		const { signal } = controller;
		this.request = controller;
		this.error = undefined;
		const key = this.progressKey;
		// Chrome reports progress over the bytes left when a page joins:
		// https://webmachinelearning.github.io/writing-assistance-apis/#create-an-ai-model-object
		const before = readProgress(key);
		if (before > 0) this.progress = { loaded: before, total: 1 };
		const report = ({ loaded, total }: DownloadProgress): void => {
			if (signal.aborted || loaded === 0) return;
			const overall = before + (1 - before) * (loaded / total);
			this.progress = { loaded: overall, total: 1 };
			saveProgress(key, overall);
		};
		try {
			if (this.kind() === 'nano') await downloadNano(this.target(), report, signal);
			else (await createChromeTranslator(this.target(), report, signal)).destroy();
			if (!signal.aborted) this.availability = 'available';
		} catch (cause) {
			if (signal.aborted) return;
			this.declined.add(key);
			// Older Chrome versions, such as 138, also need a click to join a download.
			if (cause instanceof DOMException && cause.name === 'NotAllowedError') return;
			this.error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			if (this.request === controller) {
				this.request = undefined;
				this.progress = undefined;
			}
		}
	}

	/** Stops following the download; Chrome may finish it on its own. */
	cancel(): void {
		this.declined.add(this.progressKey);
		this.request?.abort();
	}
}
