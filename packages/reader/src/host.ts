import type { GlossaryTerm, TargetLanguage, TranslationNotes } from '@yomi/engine';
import type { JobUpdate, TranslateJob, TranslatorKind } from './job';

/** The settings a reader works with, for the page it runs on. */
export interface ReaderSettings {
	readonly targetLanguage: TargetLanguage;
	readonly translator: TranslatorKind;
	readonly localModel: string;
	readonly notes: TranslationNotes;
	/** Translate each manga image as it scrolls into view. */
	readonly autoTranslate: boolean;
}

/** What a reader needs from the app it runs in: somewhere to run jobs, and its settings. */
export interface ReaderHost {
	/** Where the Comic Neue Bold lettering font is served. */
	readonly fontUrl: string;
	/** Starts a job; `listener` gets its updates until `done` or `failed`. */
	translate(jobId: string, job: TranslateJob, listener: (update: JobUpdate) => void): void;
	/** Drops a job that has not started; a running job finishes, and its updates are ignored. */
	cancel(jobId: string): void;
	/** Saves a term to the glossary that jobs read; resolves once a new job would use it. */
	saveTerm(term: GlossaryTerm): Promise<void>;
	/** Shows where the user changes the translator and the language pack. */
	openSettings(): void;
}
