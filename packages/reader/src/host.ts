import type {
	TranslatedPage,
	ResultLifetime,
	TargetLanguage,
	TranslationNotes
} from '@yomi/engine';
import type { ComposeRequest, JobUpdate, TranslateJob, TranslatorKind } from './job';
import type { FontUrl, LetteringPreferences } from './lettering';

/** The settings a reader works with, for the page it runs on. */
export interface ReaderSettings {
	readonly targetLanguage: TargetLanguage;
	readonly translator: TranslatorKind;
	readonly localModel: string;
	/** How long translated pages stay saved. */
	readonly resultLifetime: ResultLifetime;
	readonly notes: TranslationNotes;
	/** Translate each manga image as it scrolls into view. */
	readonly autoTranslate: boolean;
	/** Show the buttons over an image while the pointer is on it. Progress and errors show either way. */
	readonly hoverButtons: boolean;
	/** Offer **Add a term** among the buttons over a translated image. */
	readonly termButton: boolean;
	/** Offer **Download translation** among those buttons. A download from the menu shows its progress either way. */
	readonly downloadButton: boolean;
	/** Translate only the text inside speech bubbles, and leave sound effects and other text as drawn. */
	readonly bubblesOnly: boolean;
	readonly lettering: LetteringPreferences;
}

/** A capture of the tab the reader runs in, open until `stop`. */
export interface TabCapture {
	/** What the viewport shows now, at device pixels. */
	frame(): Promise<ImageBitmap>;
	stop(): void;
}

/** What a reader needs from the app it runs in: somewhere to run jobs, and its settings. */
export interface ReaderHost {
	/** Where each lettering font is served. */
	readonly fontUrl: FontUrl;
	/** Starts a job; `listener` gets its updates until `done` or `failed`. */
	translate(jobId: string, job: TranslateJob, listener: (update: JobUpdate) => void): void;
	/** Drops queued work, cancels any provider request and stops reporting updates for the job. */
	cancel(jobId: string): void;
	/** Draws a translation over its image at the image's full resolution, where jobs run, as a PNG. */
	compose(request: ComposeRequest): Promise<Blob>;
	/** The translators this app offers. */
	readonly translators: readonly TranslatorKind[];
	openTermForm(
		node: HTMLElement,
		page: TranslatedPage,
		finish: (saved: boolean) => void
	): () => void;
	/** Shows where the user changes the translator and the language pack. */
	openSettings(): void;
	/** Saves the translator the user picked, then shows where they set it up. */
	chooseTranslator(translator: TranslatorKind): void;
	captureTab(): Promise<TabCapture>;
}
