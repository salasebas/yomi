import type { DownloadEvent, ModelDownload } from '@yomi/engine';
import { READER_COMMANDS } from '@yomi/reader/commands';
import { TranslateJob, type JobUpdate } from '@yomi/reader/job';
import { z } from 'zod';

/** Port from a content script to the offscreen document, one per tab. */
export const PAGE_PORT = 'yomi:page';
/** Port from an extension page to the offscreen document, for model downloads. */
export const MODELS_PORT = 'yomi:models';

export const EnsureOffscreen = z.object({ type: z.literal('ensure-offscreen') });
export const OpenSettings = z.object({ type: z.literal('open-settings') });

/** An item of the context menu Chrome shows on an image. */
export const ImageMenuAction = z.enum(['translate', 'original']);

/** From the service worker or the popup to a tab's content script. */
export const TabRequest = z.discriminatedUnion('type', [
	z.object({
		type: z.literal('command'),
		command: z.enum(READER_COMMANDS)
	}),
	/** An item of the image's context menu, for the image the user last right-clicked. */
	z.object({ type: z.literal('image-menu'), action: ImageMenuAction })
]);

export type TabRequest = z.infer<typeof TabRequest>;

export const PageRequest = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('translate'), jobId: z.string(), job: TranslateJob }),
	z.object({ kind: z.literal('cancel'), jobId: z.string() })
]);

export type PageRequest = z.infer<typeof PageRequest>;

/** A job's update, addressed to the job it belongs to. */
export type PageResponse = JobUpdate & { readonly jobId: string };

export const ModelsRequest = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('download'), modelId: z.string() })
]);

export type ModelsRequest = z.infer<typeof ModelsRequest>;

/** A `snapshot` of the running downloads first, then every change to them. */
export type ModelsResponse =
	| { readonly kind: 'snapshot'; readonly downloads: readonly ModelDownload[] }
	| DownloadEvent;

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
