import { GlossaryTerm, type DownloadEvent, type ModelDownload } from '@yomi/engine';
import { TranslateJob, type JobUpdate } from '@yomi/reader/job';
import { z } from 'zod';

/** Port from a content script to the offscreen document, one per tab. */
export const PAGE_PORT = 'yomi:page';
/** Port from an extension page to the offscreen document, for model downloads. */
export const MODELS_PORT = 'yomi:models';

export const EnsureOffscreen = z.object({ type: z.literal('ensure-offscreen') });
export const OpenSettings = z.object({ type: z.literal('open-settings') });
/** From a content script to the offscreen document, which owns the extension's glossary. */
export const SaveTerm = z.object({ type: z.literal('save-term'), term: GlossaryTerm });
export const SaveTermReply = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('saved') }),
	z.object({ kind: z.literal('failed'), message: z.string() })
]);

export type SaveTermReply = z.infer<typeof SaveTermReply>;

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

/** Saves a term from a content script, whose own IndexedDB belongs to the page's origin. */
export async function saveTerm(term: GlossaryTerm): Promise<void> {
	await ensureOffscreen();
	const reply = SaveTermReply.parse(
		await browser.runtime.sendMessage({ type: 'save-term', term } satisfies z.input<
			typeof SaveTerm
		>)
	);
	if (reply.kind === 'failed') throw new Error(reply.message);
}
