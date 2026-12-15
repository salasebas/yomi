import { ApiConnection, newApiConnection } from '@yomi/engine';

/**
 * The API translator's provider, model and key, in `chrome.storage.local` apart from `settings`:
 * every content script reads `settings`, and only the extension's own pages and the service worker
 * read this. The service worker passes it to the offscreen document, which has no `chrome.storage`.
 */
const KEY = 'apiConnection';

function parseConnection(value: unknown): ApiConnection {
	const parsed = ApiConnection.safeParse(value);
	return parsed.success ? parsed.data : newApiConnection('gemini');
}

export async function loadApiConnection(): Promise<ApiConnection> {
	const stored = await browser.storage.local.get(KEY);
	return parseConnection(stored[KEY]);
}

export function watchApiConnection(listener: (value: ApiConnection) => void): () => void {
	let initial = true;
	const changed = (changes: Record<string, { newValue?: unknown }>) => {
		if (!(KEY in changes)) return;
		initial = false;
		listener(parseConnection(changes[KEY]?.newValue));
	};
	browser.storage.local.onChanged.addListener(changed);
	void loadApiConnection().then((value) => {
		if (initial) listener(value);
	});
	return () => {
		initial = false;
		browser.storage.local.onChanged.removeListener(changed);
	};
}

export async function updateApiConnection(
	edit: (current: ApiConnection) => ApiConnection
): Promise<ApiConnection> {
	return navigator.locks.request(KEY, async () => {
		const stored = await loadApiConnection();
		const next = edit(stored);
		if (next !== stored) await browser.storage.local.set({ [KEY]: next });
		return next;
	});
}
