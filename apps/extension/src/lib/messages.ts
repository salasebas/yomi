import {
	TARGET_LANGUAGES,
	type Box,
	type DownloadProgress,
	type PipelineStage,
	type TranslatedPage
} from '@yomi/engine';
import { z } from 'zod';
import { TRANSLATORS } from './settings';

/** Port from a content script to the offscreen document, one per tab. */
export const PAGE_PORT = 'yomi:page';
/** Port from an extension page to the offscreen document, for model downloads. */
export const MODELS_PORT = 'yomi:models';

export const EnsureOffscreen = z.object({ type: z.literal('ensure-offscreen') });
export const OpenSettings = z.object({ type: z.literal('open-settings') });

export const TranslateJob = z.object({
	imageUrl: z.url({ protocol: /^(https?|data|blob)$/ }),
	pageUrl: z.url(),
	targetLanguage: z.enum(TARGET_LANGUAGES),
	translator: z.enum(TRANSLATORS),
	localModel: z.string(),
	/** Ignore the cached result and translate again. */
	force: z.boolean()
});

export type TranslateJob = z.infer<typeof TranslateJob>;

export const PageRequest = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('translate'), jobId: z.string(), job: TranslateJob }),
	z.object({ kind: z.literal('cancel'), jobId: z.string() })
]);

export type PageRequest = z.infer<typeof PageRequest>;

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

/** A cleaned area as a base64 PNG; the content script decodes it without loading a URL. */
export interface EncodedPatch {
	readonly box: Box;
	readonly png: string;
}

export interface JobResult {
	readonly page: TranslatedPage;
	readonly patches: readonly EncodedPatch[];
	readonly fromCache: boolean;
}

export type PageResponse =
	| { readonly kind: 'progress'; readonly jobId: string; readonly progress: JobProgress }
	| { readonly kind: 'done'; readonly jobId: string; readonly result: JobResult }
	| { readonly kind: 'failed'; readonly jobId: string; readonly error: JobError };

export const ModelsRequest = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('download'), modelId: z.string() })
]);

export type ModelsRequest = z.infer<typeof ModelsRequest>;

export type ModelsResponse =
	| { readonly kind: 'progress'; readonly modelId: string; readonly progress: DownloadProgress }
	| { readonly kind: 'done'; readonly modelId: string }
	| { readonly kind: 'failed'; readonly modelId: string; readonly message: string };

/** Asks the service worker to create the offscreen document, which runs every model. */
export async function ensureOffscreen(): Promise<void> {
	await browser.runtime.sendMessage({ type: 'ensure-offscreen' } satisfies z.infer<
		typeof EnsureOffscreen
	>);
}

/** Content scripts cannot open the options page themselves. */
export async function openSettings(): Promise<void> {
	await browser.runtime.sendMessage({ type: 'open-settings' } satisfies z.infer<
		typeof OpenSettings
	>);
}
