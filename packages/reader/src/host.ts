import type { TargetLanguage } from '@yomi/engine';
import type { JobUpdate, TranslateJob, TranslatorKind } from './job';

/** The settings a reader works with, for the page it runs on. */
export interface ReaderSettings {
	readonly targetLanguage: TargetLanguage;
	readonly translator: TranslatorKind;
	readonly localModel: string;
	/** Translate each manga image as it scrolls into view. */
	readonly autoTranslate: boolean;
}

/** A capture of the tab the reader runs in, open until `stop`. */
export interface TabCapture {
	/** What the viewport shows now, at device pixels. */
	frame(): Promise<ImageBitmap>;
	stop(): void;
}

/** What a reader needs from the app it runs in: somewhere to run jobs, and its settings. */
export interface ReaderHost {
	/** Where the Comic Neue Bold lettering font is served. */
	readonly fontUrl: string;
	/** Starts a job; `listener` gets its updates until `done` or `failed`. */
	translate(jobId: string, job: TranslateJob, listener: (update: JobUpdate) => void): void;
	/** Drops a job that has not started; a running job finishes, and its updates are ignored. */
	cancel(jobId: string): void;
	/**
	 * Starts a capture of the tab. Call it while handling the user's click or key: a web page may
	 * need that gesture to ask for the capture. It rejects with a `NotAllowedError` when the user
	 * declines.
	 */
	captureTab(): Promise<TabCapture>;
	/** Shows where the user changes the translator and the language pack. */
	openSettings(): void;
}
