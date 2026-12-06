import type { DownloadEvent, ModelDownload } from '@yomi/engine';
import { TranslateJob, type JobUpdate } from '@yomi/reader/job';
import { z } from 'zod';

/** Port from a content script to the offscreen document, one per tab. */
export const PAGE_PORT = 'yomi:page';
/** Port from an extension page to the offscreen document, for model downloads. */
export const MODELS_PORT = 'yomi:models';

export const EnsureOffscreen = z.object({ type: z.literal('ensure-offscreen') });
export const OpenSettings = z.object({ type: z.literal('open-settings') });
export const CaptureTab = z.object({ type: z.literal('capture-tab') });

/** What the visible part of the sender's tab shows, as a PNG `data:` URL at device pixels. */
export type CaptureTabResponse =
	| { readonly kind: 'done'; readonly dataUrl: string }
	| { readonly kind: 'failed'; readonly message: string };

/** The shortcuts the manifest declares, and what each asks the tab's reader to do. */
export const AREA_COMMANDS = ['select-area', 'repeat-area'] as const;

/** Sent to a tab's content script, from a shortcut or the popup. */
export const AreaRequest = z.object({ type: z.literal('area'), command: z.enum(AREA_COMMANDS) });
export type AreaRequest = z.infer<typeof AreaRequest>;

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

/** Captures the visible part of the content script's tab, through the service worker. */
export async function captureTab(): Promise<string> {
	const response: CaptureTabResponse = await browser.runtime.sendMessage({
		type: 'capture-tab'
	} satisfies z.infer<typeof CaptureTab>);
	if (response.kind === 'failed') throw new Error(response.message);
	return response.dataUrl;
}

/** Asks the reader in `tabId` to start or repeat an area translation. */
export async function sendAreaRequest(tabId: number, request: AreaRequest): Promise<void> {
	await browser.tabs.sendMessage(tabId, request);
}
