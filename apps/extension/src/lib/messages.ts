import { ApiConnection, GlossaryTerm, type DownloadEvent, type ModelDownload } from '@yomi/engine';
import { READER_COMMANDS, type ReaderCommand } from '@yomi/reader/commands';
import { ComposeRequest, TranslateJob, type JobUpdate } from '@yomi/reader/job';
import { z } from 'zod';

/** Port from a content script to the offscreen document, one per tab. */
export const PAGE_PORT = 'yomi:page';
/** Port from an extension page to the offscreen document, for model downloads. */
export const MODELS_PORT = 'yomi:models';

export const EnsureOffscreen = z.object({ type: z.literal('ensure-offscreen') });
export const OpenSettings = z.object({ type: z.literal('open-settings') });
/** From the offscreen document, which has no `chrome.storage`, to the service worker. */
export const ReadApiConnection = z.object({ type: z.literal('read-api-connection') });

/** The right-click menu's items on an image. */
export const ImageMenuItem = z.enum(['translate', 'toggle-original', 'download', 'download-all']);
export type ImageMenuItem = z.infer<typeof ImageMenuItem>;

/** From the service worker to the tab: the user picked an item on the image they right-clicked. */
export const ImageMenuClick = z.object({
	type: z.literal('image-menu-click'),
	item: ImageMenuItem
});
export type ImageMenuClick = z.infer<typeof ImageMenuClick>;

/** From a tab to the service worker: what the image under the pointer offers, so the menu reads right. */
export const ImageMenuState = z.object({
	type: z.literal('image-menu-state'),
	working: z.boolean(),
	translated: z.boolean(),
	showsOriginal: z.boolean(),
	downloading: z.boolean(),
	/** The tab is saving its translated images into one ZIP. */
	savingAll: z.boolean()
});
export type ImageMenuState = z.infer<typeof ImageMenuState>;

export const CaptureTab = z.object({ type: z.literal('capture-tab') });

/** What the visible part of the sender's tab shows, as a PNG `data:` URL at device pixels. */
export type CaptureTabResponse =
	| { readonly kind: 'done'; readonly dataUrl: string }
	| { readonly kind: 'failed'; readonly message: string };

/** From the service worker or the popup to a tab: run a shortcut's command on its page. */
export const RunCommand = z.object({
	type: z.literal('run-command'),
	command: z.enum(READER_COMMANDS)
});
export type RunCommand = z.infer<typeof RunCommand>;

/** From a content script to the offscreen document, which owns the extension's glossary. */
export const SaveTerm = z.object({ type: z.literal('save-term'), term: GlossaryTerm });
export const SaveTermReply = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('saved') }),
	z.object({ kind: z.literal('failed'), message: z.string() })
]);

export type SaveTermReply = z.infer<typeof SaveTermReply>;

export const PageRequest = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('translate'), jobId: z.string(), job: TranslateJob }),
	z.object({ kind: z.literal('cancel'), jobId: z.string() }),
	z.object({ kind: z.literal('compose'), requestId: z.string(), request: ComposeRequest })
]);

export type PageRequest = z.infer<typeof PageRequest>;

/** A job's update, addressed to the job it belongs to, or the answer to a `compose` request. */
export type PageResponse =
	| (JobUpdate & { readonly jobId: string })
	| { readonly kind: 'png-chunk'; readonly requestId: string; readonly bytes: string }
	| { readonly kind: 'composed'; readonly requestId: string }
	| { readonly kind: 'compose-failed'; readonly requestId: string; readonly message: string };

export const ModelsRequest = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('download'), modelId: z.string() }),
	z.object({ kind: z.literal('stop'), modelId: z.string() })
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

/** The API translator's connection, read for the offscreen document by the service worker. */
export async function readApiConnection(): Promise<ApiConnection> {
	return ApiConnection.parse(
		await browser.runtime.sendMessage({ type: 'read-api-connection' } satisfies z.infer<
			typeof ReadApiConnection
		>)
	);
}

/** Captures the visible part of the content script's tab, through the service worker. */
export async function captureTab(): Promise<string> {
	const response: CaptureTabResponse = await browser.runtime.sendMessage({
		type: 'capture-tab'
	} satisfies z.infer<typeof CaptureTab>);
	if (response.kind === 'failed') throw new Error(response.message);
	return response.dataUrl;
}

/** Asks the reader in `tabId` to run `command`; rejects when Yomi does not run on that tab. */
export async function sendCommand(tabId: number, command: ReaderCommand): Promise<void> {
	await browser.tabs.sendMessage(tabId, { type: 'run-command', command } satisfies RunCommand);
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
