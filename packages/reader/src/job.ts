import {
	TARGET_LANGUAGES,
	type Box,
	type DownloadProgress,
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

/**
 * How a job uses the saved results: `read` returns the saved result when there is one, `refresh`
 * translates again and saves, and `off` neither reads nor saves. A screen area has no lasting URL
 * to save its result under, so it runs with `off`.
 */
export const CACHE_MODES = ['read', 'refresh', 'off'] as const;
export type CacheMode = (typeof CACHE_MODES)[number];

/** One image to translate. */
export const TranslateJob = z.object({
	imageUrl: z.url({ protocol: /^(https?|data|blob)$/ }),
	pageUrl: z.url(),
	targetLanguage: z.enum(TARGET_LANGUAGES),
	translator: z.enum(TRANSLATORS),
	localModel: z.string(),
	cache: z.enum(CACHE_MODES)
});

export type TranslateJob = z.infer<typeof TranslateJob>;

export type JobProgress =
	| { readonly kind: 'queued' }
	| { readonly kind: 'download'; readonly model: string; readonly progress: DownloadProgress }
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

export interface JobResult {
	readonly page: TranslatedPage;
	readonly patches: readonly EncodedPatch[];
	readonly fromCache: boolean;
}

/** What a job reports: any number of `progress` updates, then `done` or `failed`. */
export type JobUpdate =
	| { readonly kind: 'progress'; readonly progress: JobProgress }
	| { readonly kind: 'done'; readonly result: JobResult }
	| { readonly kind: 'failed'; readonly error: JobError };
