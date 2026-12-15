import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { TranslatedPage } from '../pipeline';
import type { ChapterContext } from '../translation/chapter';
import type { TargetLanguage } from '../translation/languages';
import type { SeriesContext } from '../translation/series';

/** A translated page: boxes, source text and translations, never the image itself. */
export interface CachedPage extends TranslatedPage {
	readonly imageUrl: string;
	readonly target: TargetLanguage;
	readonly savedAt: number;
	/** The page holds only the regions inside speech bubbles. */
	readonly bubblesOnly: boolean;
}

/** Pages saved before the bubbles-only setting existed hold every region and have no `bubblesOnly`. */
type StoredPage = Omit<CachedPage, 'bubblesOnly'> & { readonly bubblesOnly?: boolean };

interface YomiDatabase extends DBSchema {
	pages: { key: [string, TargetLanguage]; value: StoredPage };
	series: { key: string; value: SeriesContext };
	chapters: { key: [string, TargetLanguage]; value: ChapterContext };
}

let database: Promise<IDBPDatabase<YomiDatabase>> | undefined;

function open(): Promise<IDBPDatabase<YomiDatabase>> {
	if (database) return database;
	const opening = openDB<YomiDatabase>('yomi', 2, {
		upgrade(db, oldVersion) {
			if (oldVersion < 1) {
				db.createObjectStore('pages', { keyPath: ['imageUrl', 'target'] });
				db.createObjectStore('series', { keyPath: 'series' });
			}
			if (oldVersion < 2) db.createObjectStore('chapters', { keyPath: ['chapter', 'target'] });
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

/**
 * The saved page of `imageUrl` in `target` with the regions a job asks for. A page saved with
 * every region also answers a bubbles-only job, without the regions outside bubbles; a page saved
 * with bubbles only cannot answer a job that wants every region.
 */
export async function getCachedPage(
	imageUrl: string,
	target: TargetLanguage,
	bubblesOnly: boolean
): Promise<CachedPage | undefined> {
	const stored = await (await open()).get('pages', [imageUrl, target]);
	if (!stored) return undefined;
	const storedBubblesOnly = stored.bubblesOnly ?? false;
	if (storedBubblesOnly && !bubblesOnly) return undefined;
	return {
		...stored,
		bubblesOnly,
		regions: bubblesOnly
			? stored.regions.filter((region) => region.kind === 'bubble')
			: stored.regions
	};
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

function chapterKey(pageUrl: string): string {
	const url = new URL(pageUrl);
	return url.origin + url.pathname + url.search;
}

export async function getChapterContext(
	pageUrl: string,
	target: TargetLanguage
): Promise<ChapterContext | undefined> {
	return (await open()).get('chapters', [chapterKey(pageUrl), target]);
}

export async function putChapterContext(context: ChapterContext): Promise<void> {
	if (!context.summary.trim() && !context.characters.length && !context.glossary.length) {
		throw new Error('The local model returned no chapter notes. Try preparing the chapter again.');
	}
	await (await open()).put('chapters', { ...context, chapter: chapterKey(context.chapter) });
}

export async function countPreparedChapters(): Promise<number> {
	return (await open()).count('chapters');
}

export async function clearChapterContexts(): Promise<void> {
	await (await open()).clear('chapters');
}
