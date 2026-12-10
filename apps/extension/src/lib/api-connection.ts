import { ApiConnection, newApiConnection } from '@yomi/engine';

/**
 * The API translator's provider, model and key, in `chrome.storage.local` apart from `settings`:
 * every content script reads `settings`, and only the extension's own pages and the service worker
 * read this. The service worker passes it to the offscreen document, which has no `chrome.storage`.
 */
const KEY = 'apiConnection';

export async function loadApiConnection(): Promise<ApiConnection> {
	const stored = await browser.storage.local.get(KEY);
	const parsed = ApiConnection.safeParse(stored[KEY]);
	return parsed.success ? parsed.data : newApiConnection('gemini');
}

export async function saveApiConnection(connection: ApiConnection): Promise<void> {
	await browser.storage.local.set({ [KEY]: connection });
}
