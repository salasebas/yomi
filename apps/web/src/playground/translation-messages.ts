import type { ChromeTranslatorAvailability, LanguagePair } from '@yomi/engine';
import type { JobUpdate, TranslateJob } from '@yomi/reader/job';

export type TranslationRequest =
	| { readonly kind: 'run'; readonly jobId: string; readonly job: TranslateJob }
	| { readonly kind: 'cancel'; readonly jobId: string };

export type ChromeRequest =
	| { readonly kind: 'chrome-availability'; readonly pair: LanguagePair }
	| {
			readonly kind: 'chrome-translate';
			readonly pair: LanguagePair;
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
	| ChromeRequest;
