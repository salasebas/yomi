import {
	TARGET_LANGUAGES,
	TEXT_REMOVALS,
	type TextRemoval,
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

export const TEXT_REMOVAL_NAMES: Record<TextRemoval, string> = {
	standard: 'Standard',
	'text-mask': 'Fast'
};

export const TEXT_REMOVAL_DESCRIPTIONS: Record<TextRemoval, string> = {
	standard: 'Fills text on plain bubbles with the bubble color and redraws the rest with MI-GAN.',
	'text-mask':
		'A second model finds the letters, so most bubbles get a clean fill and their outlines stay intact. Cleans most pages several times faster.'
};

export function isTranslatorKind(value: unknown): value is TranslatorKind {
	return TRANSLATORS.some((kind) => kind === value);
}

const ImageUrl = z.url({ protocol: /^(https?|data|blob)$/ });

const BoxSchema = z.object({ x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() });

const HexColor = z.string().regex(/^#[0-9a-f]{6}$/i);

const Lettering = z.object({
	area: BoxSchema,
	rotation: z.number(),
	ink: HexColor,
	outline: HexColor,
	background: HexColor.nullable(),
	layer: z.number()
});

const RegionText = {
	texts: z.array(BoxSchema),
	source: z.string(),
	translation: z.string(),
	lettering: Lettering.optional()
};

const PageRegionSchema: z.ZodType<PageRegion> = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('bubble'), bubble: BoxSchema, ...RegionText }),
	z.object({ kind: z.literal('free'), ...RegionText })
]);

/** The translator a job uses, and the page it works for. */
const TranslatorChoice = {
	pageUrl: z.url(),
	targetLanguage: z.enum(TARGET_LANGUAGES),
	translator: z.enum(TRANSLATORS),
	localModel: z.string()
};

/** Translates one image, or shows its saved translation. */
export const TranslatePageJob = z.object({
	kind: z.literal('translate-page'),
	imageUrl: ImageUrl,
	...TranslatorChoice,
	textRemoval: z.enum(TEXT_REMOVALS),
	/** Ignore the saved translation and translate again. */
	force: z.boolean()
});

/** Reads, translates and cleans an area the user drew over a bubble the detector missed. */
export const ReadAreaJob = z.object({
	kind: z.literal('read-area'),
	imageUrl: ImageUrl,
	...TranslatorChoice,
	textRemoval: z.enum(TEXT_REMOVALS),
	box: BoxSchema,
	/** The page's regions, in reading order, as context for the translator. */
	regions: z.array(PageRegionSchema)
});

/** Translates one text of a page again; the local model sees the rest of the page. */
export const TranslateBubbleJob = z.object({
	kind: z.literal('translate-bubble'),
	...TranslatorChoice,
	texts: z.array(z.string()),
	translations: z.array(z.string()),
	index: z.number().int().nonnegative()
});

/** Saves a page the user edited, so it shows with the edits on the next visit. */
export const SavePageJob = z.object({
	kind: z.literal('save-page'),
	imageUrl: ImageUrl,
	targetLanguage: z.enum(TARGET_LANGUAGES),
	page: z.object({
		width: z.number(),
		height: z.number(),
		regions: z.array(PageRegionSchema)
	})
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
	| { readonly kind: 'download'; readonly model: string; readonly progress: DownloadProgress }
	| { readonly kind: 'stage'; readonly stage: PipelineStage | 'load-translator' | 'repaint' };

export type JobErrorCode =
	| 'chrome-translator-unsupported'
	| 'chrome-translator-download'
	| 'local-model-missing'
	| 'webgpu-required'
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

/** What a job reports: any number of `progress` updates, then `done` or `failed`. */
export type JobUpdate =
	| { readonly kind: 'progress'; readonly progress: JobProgress }
	| { readonly kind: 'done'; readonly result: JobResult }
	| { readonly kind: 'failed'; readonly error: JobError };
