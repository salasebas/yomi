import {
	RESULT_LIFETIMES,
	TARGET_LANGUAGES,
	TranslationNotes,
	type Box,
	type DownloadProgress,
	type PageRegion,
	type PipelineStage,
	type TranslationProvenance,
	type TranslatedPage
} from '@yomi/engine';
import { z } from 'zod';
import { LetteringPreferences } from './lettering';

export const TRANSLATORS = ['chrome', 'nano', 'local', 'api'] as const;
export type TranslatorKind = (typeof TRANSLATORS)[number];

export const TRANSLATOR_NAMES: Record<TranslatorKind, string> = {
	chrome: "Chrome's translator",
	nano: 'Gemini Nano',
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
	pageTitle: z.string(),
	targetLanguage: z.enum(TARGET_LANGUAGES),
	translator: z.enum(TRANSLATORS),
	localModel: z.string(),
	notes: TranslationNotes,
	/** Translate only the text inside speech bubbles. */
	bubblesOnly: z.boolean(),
	/** Saved pages older than this are deleted before the job looks for its own. */
	resultLifetime: z.enum(RESULT_LIFETIMES),
	cache: z.enum(['read', 'refresh', 'off'])
});

export type TranslateJob = z.infer<typeof TranslateJob>;

export type JobProgress =
	| { readonly kind: 'queued' }
	| { readonly kind: 'download'; readonly progress: DownloadProgress }
	| { readonly kind: 'stage'; readonly stage: PipelineStage | 'load-translator' | 'repaint' };

export type JobErrorCode =
	| 'chrome-translator-unsupported'
	| 'chrome-translator-download'
	| 'nano-setup'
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

const BoxSchema = z.object({ x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() });

const PageRegionSchema: z.ZodType<PageRegion> = z.discriminatedUnion('kind', [
	z.object({
		kind: z.literal('bubble'),
		bubble: BoxSchema,
		texts: z.array(BoxSchema).readonly(),
		source: z.string(),
		translation: z.string()
	}),
	z.object({
		kind: z.literal('free'),
		texts: z.array(BoxSchema).readonly(),
		source: z.string(),
		translation: z.string()
	})
]);

/** A translated image to draw at its full resolution, exactly as the overlay shows it. */
export const ComposeRequest = z.object({
	imageUrl: ImageUrl,
	page: z.object({
		width: z.int().positive(),
		height: z.int().positive(),
		regions: z.array(PageRegionSchema).readonly()
	}),
	patches: z.array(z.object({ box: BoxSchema, png: z.base64() })).readonly(),
	lettering: LetteringPreferences,
	targetLanguage: z.enum(TARGET_LANGUAGES),
	/** CSS pixels per image pixel where the overlay shows the image. */
	scale: z.number().positive()
});

export type ComposeRequest = z.infer<typeof ComposeRequest>;

export interface JobResult {
	readonly page: TranslatedPage;
	readonly patches: readonly EncodedPatch[];
	readonly fromCache: boolean;
	readonly selected: TranslatorKind;
	readonly provenance: TranslationProvenance | null;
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
