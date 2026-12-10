import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { z } from 'zod';
import type { TranslatedPage } from '../pipeline';
import type { TargetLanguage } from '../translation/languages';
import type { SeriesContext } from '../translation/series';

/** A translated page: boxes, source text and translations. A `data:` `imageUrl` is the image itself. */
export interface CachedPage extends TranslatedPage {
	readonly imageUrl: string;
	readonly target: TargetLanguage;
	/** The page the image was translated on. */
	readonly pageUrl: string;
	/** That page's title when the image was translated. */
	readonly pageTitle: string;
	readonly savedAt: number;
}

/** How long a translated page stays saved. */
export const RESULT_LIFETIMES = ['day', 'week', 'month', 'forever'] as const;
export type ResultLifetime = (typeof RESULT_LIFETIMES)[number];

const DAY_MS = 24 * 60 * 60 * 1000;
const LIFETIME_MS: Record<Exclude<ResultLifetime, 'forever'>, number> = {
	day: DAY_MS,
	week: 7 * DAY_MS,
	month: 30 * DAY_MS
};

/** Translations saved in a row on one page, such as a chapter read from start to end. */
export interface HistoryEntry {
	readonly pageUrl: string;
	readonly pageTitle: string;
	/** When the newest of these translations was saved. */
	readonly savedAt: number;
	/** How many different images were translated. */
	readonly images: number;
}

interface YomiDatabase extends DBSchema {
	pages: { key: [string, TargetLanguage]; value: CachedPage; indexes: { savedAt: number } };
	series: { key: string; value: SeriesContext };
}

let database: Promise<IDBPDatabase<YomiDatabase>> | undefined;

function open(): Promise<IDBPDatabase<YomiDatabase>> {
	if (database) return database;
	const opening = openDB<YomiDatabase>('yomi', 2, {
		upgrade(db, oldVersion) {
			if (oldVersion < 1) db.createObjectStore('series', { keyPath: 'series' });
			if (oldVersion === 1) db.deleteObjectStore('pages');
			db.createObjectStore('pages', { keyPath: ['imageUrl', 'target'] }).createIndex(
				'savedAt',
				'savedAt'
			);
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

/** Deletes the pages saved longer than `lifetime` before `now`. */
export async function forgetExpiredPages(lifetime: ResultLifetime, now: number): Promise<void> {
	if (lifetime === 'forever') return;
	const transaction = (await open()).transaction('pages', 'readwrite');
	const expired = IDBKeyRange.upperBound(now - LIFETIME_MS[lifetime]);
	for await (const cursor of transaction.store.index('savedAt').iterate(expired)) {
		await cursor.delete();
	}
	await transaction.done;
}

/**
 * The newest `limit` history entries, newest first, and whether older ones exist. An entry ends
 * where a translation from another page comes between two from the same page.
 */
export async function readHistory(
	limit: number
): Promise<{ entries: HistoryEntry[]; more: boolean }> {
	const runs: { first: CachedPage; images: Set<string> }[] = [];
	const finish = (more: boolean) => ({
		entries: runs.map(({ first, images }) => ({
			pageUrl: first.pageUrl,
			pageTitle: first.pageTitle,
			savedAt: first.savedAt,
			images: images.size
		})),
		more
	});
	const pages = (await open()).transaction('pages').store.index('savedAt');
	for await (const { value: page } of pages.iterate(null, 'prev')) {
		const current = runs.at(-1);
		if (current?.first.pageUrl === page.pageUrl) {
			current.images.add(page.imageUrl);
			continue;
		}
		if (runs.length === limit) return finish(true);
		runs.push({ first: page, images: new Set([page.imageUrl]) });
	}
	return finish(false);
}

const ChromiumEstimate = z.object({ usageDetails: z.object({ indexedDB: z.number() }) });

/**
 * The bytes IndexedDB takes in this origin. Only Chromium reports it, in the non-standard
 * `usageDetails` of the storage estimate; other browsers return undefined.
 */
export async function indexedDbBytes(): Promise<number | undefined> {
	const estimate = ChromiumEstimate.safeParse(await navigator.storage.estimate());
	return estimate.success ? estimate.data.usageDetails.indexedDB : undefined;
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
