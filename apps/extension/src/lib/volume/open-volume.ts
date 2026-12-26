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
const lockName = (tab: string) => `yomi:volume:${tab}`;

const database = () =>
	openDB<OpenVolumes>('yomi-open-volumes', 1, {
		upgrade(db) {
			db.createObjectStore('volumes');
		}
	});

/** This tab's name, which `sessionStorage` keeps across reloads. Its lock tells other tabs it is open. */
function tabName(): string {
	const tab = sessionStorage.getItem(TAB_KEY) ?? crypto.randomUUID();
	sessionStorage.setItem(TAB_KEY, tab);
	return tab;
}

/** Copies what this tab has open to the extension's own storage, so a reload can open it again. */
export async function keepOpenVolume(source: VolumeSource): Promise<void> {
	await (await database()).put('volumes', source, tabName());
}

export async function forgetOpenVolume(): Promise<void> {
	await (await database()).delete('volumes', tabName());
}

/** What this tab had open before it reloaded. Deletes the copies of tabs that were closed. */
export async function restoreOpenVolume(): Promise<VolumeSource | undefined> {
	const tab = tabName();
	void navigator.locks.request(lockName(tab), () => new Promise(() => {}));
	const db = await database();
	const { held = [], pending = [] } = await navigator.locks.query();
	const open = new Set([...held, ...pending].map(({ name }) => name));
	for (const other of await db.getAllKeys('volumes')) {
		if (other !== tab && !open.has(lockName(other))) await db.delete('volumes', other);
	}
	return db.get('volumes', tab);
}
