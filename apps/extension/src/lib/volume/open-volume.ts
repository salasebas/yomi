import { openDB, type DBSchema } from 'idb';
import type { FolderImage } from './folder';

/** What the user picked to open a volume. */
export type VolumeSource =
	| { readonly kind: 'file'; readonly file: File }
	| { readonly kind: 'folder'; readonly images: readonly FolderImage[] };

interface OpenVolumes extends DBSchema {
	volumes: { key: string; value: VolumeSource };
}

const TAB_KEY = 'yomi:tab';

const database = () =>
	openDB<OpenVolumes>('yomi-open-volumes', 1, {
		upgrade(db) {
			db.createObjectStore('volumes');
		}
	});

async function volumeOwner() {
	const id = (await browser.tabs.getCurrent())?.id;
	if (id === undefined) throw new Error('The reader needs a browser tab.');
	const session = sessionStorage.getItem(TAB_KEY) ?? crypto.randomUUID();
	return { id, session, key: [id, session].join(':') };
}

const currentTab = volumeOwner();

/** Copies what this tab has open to the extension's own storage, so a reload can open it again. */
export async function keepOpenVolume(source: VolumeSource): Promise<void> {
	sessionStorage.removeItem(TAB_KEY);
	const tab = await currentTab;
	await (await database()).put('volumes', source, tab.key);
	sessionStorage.setItem(TAB_KEY, tab.session);
}

export async function forgetOpenVolume(): Promise<void> {
	const tab = await currentTab;
	try {
		await (await database()).delete('volumes', tab.key);
	} catch (error) {
		if (sessionStorage.getItem(TAB_KEY) === tab.session) throw error;
		console.error('Yomi will retry removal of stale copies next time the reader opens', { error });
	}
	sessionStorage.removeItem(TAB_KEY);
}

/** What this tab had open before it reloaded. Deletes the copies of tabs that were closed. */
export async function restoreOpenVolume(): Promise<VolumeSource | undefined> {
	const tab = await currentTab;
	const db = await database();
	const keys = await db.getAllKeys('volumes');
	const open = new Set((await browser.tabs.query({})).map(({ id }) => id));
	for (const key of keys) {
		const id = Number(key.split(':')[0]);
		if (!open.has(id) || (id === tab.id && key !== tab.key)) await db.delete('volumes', key);
	}
	return db.get('volumes', tab.key);
}
