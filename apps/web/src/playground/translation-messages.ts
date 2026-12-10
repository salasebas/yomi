import type { ChromeTranslatorAvailability, TargetLanguage } from '@yomi/engine';
import type { ChapterJob, ChapterUpdate, JobUpdate, TranslateJob } from '@yomi/reader/job';

export type TranslationRequest =
	| { readonly kind: 'run'; readonly jobId: string; readonly job: TranslateJob }
	| { readonly kind: 'prepare-chapter'; readonly jobId: string; readonly job: ChapterJob }
	| { readonly kind: 'cancel'; readonly jobId: string };

export type ChromeRequest =
	| { readonly kind: 'chrome-availability'; readonly target: TargetLanguage }
	| {
			readonly kind: 'chrome-translate';
			readonly target: TargetLanguage;
			readonly texts: readonly string[];
	  };

export type ChromeResult = {
	readonly 'chrome-availability': ChromeTranslatorAvailability;
	readonly 'chrome-translate': string[];
};

export type ChromeReply<Value> =
	| { readonly kind: 'done'; readonly value: Value }
	| { readonly kind: 'failed'; readonly message: string };

export type TranslationEvent =
	| { readonly kind: 'job'; readonly jobId: string; readonly update: JobUpdate }
	| { readonly kind: 'chapter'; readonly jobId: string; readonly update: ChapterUpdate }
	| ChromeRequest;
