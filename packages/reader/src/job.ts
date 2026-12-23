import {
	RESULT_LIFETIMES,
	TARGET_LANGUAGES,
	TranslationNotes,
	type Box,
	type DownloadProgress,
	type PageRegion,
	type PipelineStage,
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

const BoxSchema = z.object({ x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() });

const HexColor = z.string().regex(/^#[0-9a-f]{6}$/i);

const RegionText = {
	texts: z.array(BoxSchema).readonly(),
	source: z.string(),
	translation: z.string(),
	lettering: z
		.object({
			area: BoxSchema,
			rotation: z.number(),
			ink: HexColor,
			outline: HexColor,
			background: HexColor.nullable(),
			layer: z.number()
		})
		.optional()
};

const PageRegionSchema: z.ZodType<PageRegion> = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('bubble'), bubble: BoxSchema, ...RegionText }),
	z.object({ kind: z.literal('free'), ...RegionText })
]);

const PageSchema = z.object({
	width: z.int().positive(),
	height: z.int().positive(),
	regions: z.array(PageRegionSchema).readonly()
});

/** The image a job works on, and what its saved translation is filed under. */
const PageSource = z.object({
	imageUrl: ImageUrl,
	pageUrl: z.url(),
	pageTitle: z.string(),
	targetLanguage: z.enum(TARGET_LANGUAGES),
	/** Translate only the text inside speech bubbles. */
	bubblesOnly: z.boolean()
});

export type PageSource = z.infer<typeof PageSource>;

/** The translator a job uses, and how the user wants it to translate. */
const TranslatorSettings = z.object({
	translator: z.enum(TRANSLATORS),
	localModel: z.string(),
	notes: TranslationNotes
});

/** Translates one image, or shows its saved translation. */
export const TranslatePageJob = z.object({
	kind: z.literal('translate-page'),
	...PageSource.shape,
	...TranslatorSettings.shape,
	/** Saved pages older than this are deleted before the job looks for its own. */
	resultLifetime: z.enum(RESULT_LIFETIMES),
	/**
	 * `read` answers with the saved page; `refresh` translates again, unless the user edited the
	 * saved page, which it answers with; `replace` discards those edits too. `off` neither reads nor
	 * saves.
	 */
	cache: z.enum(['read', 'refresh', 'replace', 'off'])
});

/** Reads, translates and cleans an area the user drew over text the detector missed. */
export const ReadAreaJob = z.object({
	kind: z.literal('read-area'),
	...PageSource.pick({ imageUrl: true, pageUrl: true, targetLanguage: true }).shape,
	...TranslatorSettings.shape,
	box: BoxSchema,
	/** The page's regions, in reading order, as context for the translator. */
	regions: z.array(PageRegionSchema).readonly()
});

/** Translates one text of a page again, with the rest of the page as context. */
export const TranslateBubbleJob = z.object({
	kind: z.literal('translate-bubble'),
	...PageSource.pick({ pageUrl: true, targetLanguage: true }).shape,
	...TranslatorSettings.shape,
	texts: z.array(z.string()),
	translations: z.array(z.string()),
	index: z.int().nonnegative()
});

/** Saves a page the user edited, so the next visit shows it with the edits. */
export const SavePageJob = z.object({
	kind: z.literal('save-page'),
	...PageSource.shape,
	page: PageSchema
});

export const Job = z.discriminatedUnion('kind', [
	TranslatePageJob,
	ReadAreaJob,
	TranslateBubbleJob,
	SavePageJob
]);

export type Job = z.infer<typeof Job>;
export type TranslatePageJob = z.infer<typeof TranslatePageJob>;
export type ReadAreaJob = z.infer<typeof ReadAreaJob>;
export type TranslateBubbleJob = z.infer<typeof TranslateBubbleJob>;
export type SavePageJob = z.infer<typeof SavePageJob>;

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
	| 'no-text'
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

/** A translated image to draw at its full resolution, exactly as the overlay shows it. */
export const ComposeRequest = z.object({
	imageUrl: ImageUrl,
	page: PageSchema,
	patches: z.array(z.object({ box: BoxSchema, png: z.base64() })).readonly(),
	lettering: LetteringPreferences,
	targetLanguage: z.enum(TARGET_LANGUAGES),
	/** CSS pixels per image pixel where the overlay shows the image. */
	scale: z.number().positive()
});

export type ComposeRequest = z.infer<typeof ComposeRequest>;

export type JobResult =
	| {
			readonly kind: 'translate-page';
			readonly page: TranslatedPage;
			/** The patches of each region, in the order of `page.regions`. */
			readonly patches: readonly (readonly EncodedPatch[])[];
			readonly fromCache: boolean;
			/** Whether the user changed the saved page by hand. */
			readonly edited: boolean;
	  }
	| {
			readonly kind: 'read-area';
			readonly region: PageRegion;
			readonly patches: readonly EncodedPatch[];
	  }
	| { readonly kind: 'translate-bubble'; readonly translation: string }
	| { readonly kind: 'save-page' };

export type ResultOf<Kind extends Job['kind']> = Extract<JobResult, { kind: Kind }>;

export function isResultOf<Kind extends Job['kind']>(
	result: JobResult,
	kind: Kind
): result is ResultOf<Kind> {
	return result.kind === kind;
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
