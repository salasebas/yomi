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

/**
 * A model Chrome downloads and owns: Gemini Nano, or the language pack for one target language.
 * Create it while a component initializes; until the component goes away it follows a download and
 * asks Chrome again when the reader returns to the page, since another page can change the answer.
 */
export class ChromePack {
	/** `undefined` until Chrome answers. */
	availability = $state<ChromeTranslatorAvailability | undefined>();
	progress = $state<DownloadProgress | undefined>();
	error = $state<string | undefined>();
	private request = $state<AbortController>();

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
					if (value === 'downloading') timer = setTimeout(refresh, POLL_MS);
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

	/** Starts the download, or joins the one Chrome runs. Chrome needs a click to allow it. */
	async download(): Promise<void> {
		const controller = new AbortController();
		const { signal } = controller;
		this.request = controller;
		this.error = undefined;
		const report = (next: DownloadProgress): void => {
			if (!signal.aborted && next.loaded > 0) this.progress = next;
		};
		try {
			if (this.kind() === 'nano') await downloadNano(this.target(), report, signal);
			else (await createChromeTranslator(this.target(), report, signal)).destroy();
			if (!signal.aborted) this.availability = 'available';
		} catch (cause) {
			if (!signal.aborted) this.error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			if (this.request === controller) {
				this.request = undefined;
				this.progress = undefined;
			}
		}
	}

	/** Stops following the download; Chrome may finish it on its own. */
	cancel(): void {
		this.request?.abort();
	}
}
