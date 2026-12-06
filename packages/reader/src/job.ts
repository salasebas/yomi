import {
	TARGET_LANGUAGES,
	TEXT_REMOVALS,
	type TextRemoval,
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

export const TEXT_REMOVAL_NAMES: Record<TextRemoval, string> = {
	standard: 'Standard',
	'text-mask': 'Text mask (experimental)'
};

export const TEXT_REMOVAL_DESCRIPTIONS: Record<TextRemoval, string> = {
	standard: 'Fills text on plain bubbles with the bubble color and redraws the rest with MI-GAN.',
	'text-mask':
		'A second model finds the letters, so most bubbles get a clean fill and their outlines stay intact. Cleans most pages several times faster.'
};

export function isTranslatorKind(value: unknown): value is TranslatorKind {
	return TRANSLATORS.some((kind) => kind === value);
}

/** One image to translate. */
export const TranslateJob = z.object({
	imageUrl: z.url({ protocol: /^(https?|data|blob)$/ }),
	pageUrl: z.url(),
	targetLanguage: z.enum(TARGET_LANGUAGES),
	translator: z.enum(TRANSLATORS),
	localModel: z.string(),
	textRemoval: z.enum(TEXT_REMOVALS),
	/** Ignore the cached result and translate again. */
	force: z.boolean()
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
