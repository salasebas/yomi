import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { TranslatedPage } from '../pipeline';
import type { TargetLanguage } from '../translation/languages';
import type { SeriesContext } from '../translation/series';

/** A translated page: boxes, source text and translations, never the image itself. */
export interface CachedPage extends TranslatedPage {
	readonly imageUrl: string;
	readonly target: TargetLanguage;
	readonly savedAt: number;
	/** Whether the user changed the page by hand. Pages saved before manual edits leave it out. */
	readonly edited?: boolean;
}

interface YomiDatabase extends DBSchema {
	pages: { key: [string, TargetLanguage]; value: CachedPage };
	series: { key: string; value: SeriesContext };
}

let database: Promise<IDBPDatabase<YomiDatabase>> | undefined;

function open(): Promise<IDBPDatabase<YomiDatabase>> {
	if (database) return database;
	const opening = openDB<YomiDatabase>('yomi', 1, {
		upgrade(db) {
			db.createObjectStore('pages', { keyPath: ['imageUrl', 'target'] });
			db.createObjectStore('series', { keyPath: 'series' });
		},
		// An open connection blocks another extension page from upgrading or deleting the
		// database until it closes; close it and reopen on the next call.
		blocking() {
			if (database === opening) database = undefined;
			void opening.then((db) => db.close());
		},
		terminated() {
			if (database === opening) database = undefined;
		}
	});
	database = opening;
	return opening;
}

export async function getCachedPage(
	imageUrl: string,
	target: TargetLanguage
): Promise<CachedPage | undefined> {
	return (await open()).get('pages', [imageUrl, target]);
}

export async function putCachedPage(page: CachedPage): Promise<void> {
	await (await open()).put('pages', page);
}

export async function countCachedPages(): Promise<number> {
	return (await open()).count('pages');
}

export async function clearCachedPages(): Promise<void> {
	await (await open()).clear('pages');
}

export async function getSeriesContext(series: string): Promise<SeriesContext | undefined> {
	return (await open()).get('series', series);
}

export async function putSeriesContext(context: SeriesContext): Promise<void> {
	await (await open()).put('series', context);
}

export async function clearSeriesContexts(): Promise<void> {
	await (await open()).clear('series');
}
