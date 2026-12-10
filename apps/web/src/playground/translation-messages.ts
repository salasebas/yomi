import type { ChromeTranslatorAvailability, TargetLanguage } from '@yomi/engine';
import type { ComposeRequest, JobUpdate, TranslateJob } from '@yomi/reader/job';

export type TranslationRequest =
	| { readonly kind: 'run'; readonly jobId: string; readonly job: TranslateJob }
	| { readonly kind: 'cancel'; readonly jobId: string }
	| { readonly kind: 'compose'; readonly requestId: string; readonly request: ComposeRequest };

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
	| { readonly kind: 'composed'; readonly requestId: string; readonly png: Blob }
	| { readonly kind: 'compose-failed'; readonly requestId: string; readonly message: string }
	| ChromeRequest;
