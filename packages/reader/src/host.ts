import type { TargetLanguage } from '@yomi/engine';
import type { ChapterJob, ChapterUpdate, JobUpdate, TranslateJob, TranslatorKind } from './job';

/** The settings a reader works with, for the page it runs on. */
export interface ReaderSettings {
	readonly targetLanguage: TargetLanguage;
	readonly translator: TranslatorKind;
	readonly localModel: string;
	/** Translate each manga image as it scrolls into view. */
	readonly autoTranslate: boolean;
	/** Show the buttons over an image while the pointer is on it. Progress and errors show either way. */
	readonly hoverButtons: boolean;
	/** Translate only the text inside speech bubbles, and leave sound effects and other text as drawn. */
	readonly bubblesOnly: boolean;
}

/** What a reader needs from the app it runs in: somewhere to run jobs, and its settings. */
export interface ReaderHost {
	/** Where the Comic Neue Bold lettering font is served. */
	readonly fontUrl: string;
	/** Starts a job; `listener` gets its updates until `done` or `failed`. */
	translate(jobId: string, job: TranslateJob, listener: (update: JobUpdate) => void): void;
	/** Starts preparing a chapter; `listener` gets its updates until `done` or `failed`. */
	prepareChapter(jobId: string, job: ChapterJob, listener: (update: ChapterUpdate) => void): void;
	/** Drops queued work, cancels chapter preparation or a provider request and stops reporting updates for the job. */
	cancel(jobId: string): void;
	/** The translators this app offers. */
	readonly translators: readonly TranslatorKind[];
	/** Shows where the user changes the translator and the language pack. */
	openSettings(): void;
	/** Saves the translator the user picked, then shows where they set it up. */
	chooseTranslator(translator: TranslatorKind): void;
}
