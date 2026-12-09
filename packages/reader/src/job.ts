import {
	RESULT_LIFETIMES,
	TARGET_LANGUAGES,
	type Box,
	type DownloadProgress,
	type PageRegion,
	type PipelineStage,
	type TranslatedPage
} from '@yomi/engine';
import { z } from 'zod';

export const TRANSLATORS = ['chrome', 'local'] as const;
export type TranslatorKind = (typeof TRANSLATORS)[number];

export const TRANSLATOR_NAMES: Record<TranslatorKind, string> = {
	chrome: "Chrome's translator",
	local: 'Local model'
};

export function isTranslatorKind(value: unknown): value is TranslatorKind {
	return TRANSLATORS.some((kind) => kind === value);
}

/** One image to translate. */
export const TranslateJob = z.object({
	imageUrl: z.url({ protocol: /^(https?|data|blob)$/ }),
	pageUrl: z.url(),
	pageTitle: z.string(),
	targetLanguage: z.enum(TARGET_LANGUAGES),
	translator: z.enum(TRANSLATORS),
	localModel: z.string(),
	/** Saved pages older than this are deleted before the job looks for its own. */
	resultLifetime: z.enum(RESULT_LIFETIMES),
	/** Ignore the cached result and translate again. */
	force: z.boolean()
});

export type TranslateJob = z.infer<typeof TranslateJob>;

export type JobProgress =
	| { readonly kind: 'queued' }
	| { readonly kind: 'download'; readonly progress: DownloadProgress }
	| { readonly kind: 'stage'; readonly stage: PipelineStage | 'load-translator' | 'repaint' };

export type JobErrorCode =
	| 'chrome-translator-unsupported'
	| 'chrome-translator-download'
	| 'local-model-missing'
	| 'webgpu-required'
	| 'image-unreadable'
	| 'failed';

export interface JobError {
	readonly code: JobErrorCode;
	readonly message: string;
}

/** A cleaned area as a base64 PNG, so it crosses a message port as a string. */
export interface EncodedPatch {
	readonly box: Box;
	readonly png: string;
}

/** A translated region with the patches that clear its source text, sent before the whole page. */
export interface EncodedBubble {
	/** The region's place in reading order. */
	readonly index: number;
	/** The size of the image the region belongs to. */
	readonly width: number;
	readonly height: number;
	readonly region: PageRegion;
	readonly patches: readonly EncodedPatch[];
}

export interface JobResult {
	readonly page: TranslatedPage;
	readonly patches: readonly EncodedPatch[];
	readonly fromCache: boolean;
}

/** What a job reports while it runs. A region can come again in a later `bubble` when the translator retries. */
export type JobReport =
	| { readonly kind: 'progress'; readonly progress: JobProgress }
	| { readonly kind: 'bubble'; readonly bubble: EncodedBubble };

/** What a job reports: any number of reports while it runs, then `done` or `failed`. */
export type JobUpdate =
	| JobReport
	| { readonly kind: 'done'; readonly result: JobResult }
	| { readonly kind: 'failed'; readonly error: JobError };

export function isFinal(update: JobUpdate): boolean {
	return update.kind === 'done' || update.kind === 'failed';
}
