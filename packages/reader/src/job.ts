import {
	TARGET_LANGUAGES,
	type Box,
	type DownloadProgress,
	type PageRegion,
	type PipelineStage,
	type TranslatedPage
} from '@yomi/engine';
import { z } from 'zod';

export const TRANSLATORS = ['chrome', 'local', 'api'] as const;
export type TranslatorKind = (typeof TRANSLATORS)[number];

export const TRANSLATOR_NAMES: Record<TranslatorKind, string> = {
	chrome: "Chrome's translator",
	local: 'Local model',
	api: 'Your API key'
};

export function isTranslatorKind(value: unknown): value is TranslatorKind {
	return TRANSLATORS.some((kind) => kind === value);
}

const ImageUrl = z.url({ protocol: /^(https?|data|blob)$/ });

/** One image to translate. */
export const TranslateJob = z.object({
	imageUrl: ImageUrl,
	pageUrl: z.url(),
	targetLanguage: z.enum(TARGET_LANGUAGES),
	translator: z.enum(TRANSLATORS),
	localModel: z.string(),
	/** Translate only the text inside speech bubbles. */
	bubblesOnly: z.boolean(),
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
	| 'api-translator-setup'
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

/** The manga pages of a chapter to read with the local model before translating it. */
export const ChapterJob = z.object({
	pageUrl: z.url(),
	/** The chapter's pages in reading order. */
	imageUrls: z.array(ImageUrl).min(1),
	bubblesOnly: z.boolean(),
	targetLanguage: z.enum(TARGET_LANGUAGES),
	localModel: z.string()
});

export type ChapterJob = z.infer<typeof ChapterJob>;

export type ChapterProgress =
	| { readonly kind: 'queued' }
	| { readonly kind: 'download'; readonly progress: DownloadProgress }
	/** `done` pages of `total` read with OCR. */
	| { readonly kind: 'read'; readonly done: number; readonly total: number }
	| { readonly kind: 'load-translator' }
	/** `done` requests of `total` in which the local model takes notes on the pages. */
	| { readonly kind: 'take-notes'; readonly done: number; readonly total: number };

export interface ChapterResult {
	readonly pageCount: number;
	/** The pages Yomi could read; the others failed to load. */
	readonly pagesRead: number;
}

export type ChapterUpdate =
	| { readonly kind: 'progress'; readonly progress: ChapterProgress }
	| { readonly kind: 'done'; readonly result: ChapterResult }
	| { readonly kind: 'failed'; readonly error: JobError };

export function isFinal(update: JobUpdate | ChapterUpdate): boolean {
	return update.kind === 'done' || update.kind === 'failed';
}
