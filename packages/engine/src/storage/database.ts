import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { z } from 'zod';
import { readingIndex } from '../detection/regions';
import { coverage, union } from '../geometry';
import type { PageRegion, TranslatedPage } from '../pipeline';
import { TARGET_LANGUAGES, type TargetLanguage } from '../translation/languages';
import { locateSeries, nanoSeriesKey, type SeriesContext } from '../translation/series';
import { sha256Hex } from './model-store';
import type { GlossaryTerm, GlossaryTermKey } from '../translation/glossary';

/** A translated page: boxes, source text and translations, never the image itself. */
export interface CachedPage extends TranslatedPage {
	/** From `imageKey`. */
	readonly imageKey: string;
	readonly bubblesOnly: boolean;
	readonly target: TargetLanguage;
	/** The page the image was translated on. */
	readonly pageUrl: string;
	/** That page's title when the image was translated. */
	readonly pageTitle: string;
	readonly savedAt: number;
	/** Whether the user changed the page by hand. Pages saved before manual edits leave it out. */
	readonly edited?: boolean;
}

/** A series context and when it was last saved, so it expires like the pages it came from. */
export interface SavedSeries extends SeriesContext {
	readonly savedAt: number;
}

/** How long a translated page or series context stays saved. */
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
	/** When the oldest of these translations was saved. */
	readonly firstSavedAt: number;
	/** When the newest of these translations was saved. */
	readonly savedAt: number;
	/** How many different images were translated. */
	readonly images: number;
}

/** What `forgetHistoryEntry` deleted, to put back with `restoreHistoryEntry`. */
export interface ForgottenEntry {
	readonly pages: readonly CachedPage[];
	readonly series: readonly SavedSeries[];
}

interface YomiDatabase extends DBSchema {
	pages: { key: [string, TargetLanguage]; value: CachedPage; indexes: { savedAt: number } };
	series: { key: string; value: SavedSeries; indexes: { savedAt: number } };
	glossary: { key: [string, string]; value: GlossaryTerm };
}

let database: Promise<IDBPDatabase<YomiDatabase>> | undefined;

function open(): Promise<IDBPDatabase<YomiDatabase>> {
	if (database) return database;
	const opening = openDB<YomiDatabase>('yomi', 4, {
		upgrade(db, oldVersion) {
			if (oldVersion < 3) {
				for (const name of ['pages', 'series'] as const) {
					if (db.objectStoreNames.contains(name)) db.deleteObjectStore(name);
				}
				db.createObjectStore('pages', { keyPath: ['imageKey', 'target'] }).createIndex(
					'savedAt',
					'savedAt'
				);
				db.createObjectStore('series', { keyPath: 'series' }).createIndex('savedAt', 'savedAt');
			}
			if (!db.objectStoreNames.contains('glossary'))
				db.createObjectStore('glossary', { keyPath: ['site', 'source'] });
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
 * The key a translated image is saved under: its URL, or for a `data:` URL, which holds the image
 * itself, `sha256:` and the hash of that URL.
 */
export async function imageKey(imageUrl: string): Promise<string> {
	if (!imageUrl.startsWith('data:')) return imageUrl;
	return `sha256:${await sha256Hex(new TextEncoder().encode(imageUrl))}`;
}

/**
 * The saved translation of an image. A page the user edited by hand answers on every site and with
 * free text on or off, because translating it again would discard the edits.
 */
export async function getCachedPage(
	imageKey: string,
	target: TargetLanguage,
	bubblesOnly: boolean,
	pageUrl?: string
): Promise<CachedPage | undefined> {
	const stored = await (await open()).get('pages', [imageKey, target]);
	if (!stored) return undefined;
	if (stored.edited) return withRegionsFor(stored, bubblesOnly);
	if (pageUrl !== undefined && new URL(stored.pageUrl).hostname !== new URL(pageUrl).hostname)
		return undefined;

	if (stored.bubblesOnly && !bubblesOnly) return undefined;
	return withRegionsFor(stored, bubblesOnly);
}

function withRegionsFor(stored: CachedPage, bubblesOnly: boolean): CachedPage {
	return {
		...stored,
		bubblesOnly,
		regions: bubblesOnly
			? stored.regions.filter((region) => region.kind === 'bubble')
			: stored.regions
	};
}

/** Saves a translated page. A page the user edited by hand stays, unless `discardEdits`. */
export async function putCachedPage(
	page: CachedPage,
	{ discardEdits }: { readonly discardEdits: boolean }
): Promise<void> {
	const transaction = (await open()).transaction('pages', 'readwrite');
	const stored = await transaction.store.get([page.imageKey, page.target]);
	if (discardEdits || !stored?.edited) await transaction.store.put(page);
	await transaction.done;
}

/** Whether most of the text of `region` lies inside the text of `other`. */
function coversText(other: PageRegion, region: PageRegion): boolean {
	return coverage(region.texts.reduce(union), other.texts.reduce(union)) > 0.5;
}

/**
 * Saves a page the user changed by hand. A page edited with bubbles only keeps the free text that
 * was saved with it, which the user did not see, except where the user drew a bubble over it.
 */
export async function putEditedPage(page: CachedPage): Promise<void> {
	const transaction = (await open()).transaction('pages', 'readwrite');
	const stored = await transaction.store.get([page.imageKey, page.target]);
	const hidesFreeText = page.bubblesOnly && stored !== undefined && !stored.bubblesOnly;
	const freeText = hidesFreeText
		? stored.regions.filter(
				(region) =>
					region.kind === 'free' && !page.regions.some((other) => coversText(other, region))
			)
		: [];
	const regions = freeText.reduce<readonly PageRegion[]>(
		(all, region) => all.toSpliced(readingIndex(all, region), 0, region),
		page.regions
	);
	await transaction.store.put({
		...page,
		regions,
		bubblesOnly: page.bubblesOnly && !hidesFreeText,
		edited: true
	});
	await transaction.done;
}

export async function countCachedPages(): Promise<number> {
	return (await open()).count('pages');
}

export async function clearCachedPages(): Promise<void> {
	await (await open()).clear('pages');
}

/** Deletes the pages and series contexts saved longer than `lifetime` before `now`. */
export async function forgetExpired(lifetime: ResultLifetime, now: number): Promise<void> {
	if (lifetime === 'forever') return;
	const transaction = (await open()).transaction(['pages', 'series'], 'readwrite');
	const expired = IDBKeyRange.upperBound(now - LIFETIME_MS[lifetime]);
	const pages = transaction.objectStore('pages').index('savedAt');
	for await (const cursor of pages.iterate(expired)) await cursor.delete();
	const series = transaction.objectStore('series').index('savedAt');
	for await (const cursor of series.iterate(expired)) await cursor.delete();
	await transaction.done;
}

/**
 * The newest `limit` history entries, newest first, and whether older ones exist. An entry ends
 * where a translation from another page comes between two from the same page.
 */
export async function readHistory(
	limit: number
): Promise<{ entries: HistoryEntry[]; more: boolean }> {
	const runs: { newest: CachedPage; firstSavedAt: number; images: Set<string> }[] = [];
	const finish = (more: boolean) => ({
		entries: runs.map(({ newest, firstSavedAt, images }) => ({
			pageUrl: newest.pageUrl,
			pageTitle: newest.pageTitle,
			firstSavedAt,
			savedAt: newest.savedAt,
			images: images.size
		})),
		more
	});
	const pages = (await open()).transaction('pages').store.index('savedAt');
	for await (const { value: page } of pages.iterate(null, 'prev')) {
		const current = runs.at(-1);
		if (current?.newest.pageUrl === page.pageUrl) {
			current.images.add(page.imageKey);
			current.firstSavedAt = page.savedAt;
			continue;
		}
		if (runs.length === limit) return finish(true);
		runs.push({ newest: page, firstSavedAt: page.savedAt, images: new Set([page.imageKey]) });
	}
	return finish(false);
}

/** Deletes the translations of one history entry and the context of its page's series. */
export async function forgetHistoryEntry(entry: HistoryEntry): Promise<ForgottenEntry> {
	const transaction = (await open()).transaction(['pages', 'series'], 'readwrite');
	const pages: CachedPage[] = [];
	const span = IDBKeyRange.bound(entry.firstSavedAt, entry.savedAt);
	for await (const cursor of transaction.objectStore('pages').index('savedAt').iterate(span)) {
		if (cursor.value.pageUrl !== entry.pageUrl) continue;
		pages.push(cursor.value);
		await cursor.delete();
	}
	const seriesStore = transaction.objectStore('series');
	const seriesKey = locateSeries(entry.pageUrl).series;
	const series: SavedSeries[] = [];
	for (const key of [
		seriesKey,
		...TARGET_LANGUAGES.map((target) => nanoSeriesKey(seriesKey, target))
	]) {
		const saved = await seriesStore.get(key);
		if (saved) {
			series.push(saved);
			await seriesStore.delete(key);
		}
	}
	await transaction.done;
	return { pages, series };
}

export async function restoreHistoryEntry({ pages, series }: ForgottenEntry): Promise<void> {
	const transaction = (await open()).transaction(['pages', 'series'], 'readwrite');
	const writes: Promise<unknown>[] = pages.map((page) =>
		transaction.objectStore('pages').put(page)
	);
	for (const context of series) writes.push(transaction.objectStore('series').put(context));
	await Promise.all([...writes, transaction.done]);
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

export async function getSeriesContext(series: string): Promise<SavedSeries | undefined> {
	return (await open()).get('series', series);
}

export async function putSeriesContext(context: SavedSeries): Promise<void> {
	await (await open()).put('series', context);
}

export async function clearSeriesContexts(): Promise<void> {
	await (await open()).clear('series');
}

const GLOSSARY_CHANNEL = 'yomi:glossary';

function announceGlossaryChange(): void {
	const channel = new BroadcastChannel(GLOSSARY_CHANNEL);
	channel.postMessage('changed');
	channel.close();
}

/** Calls `listener` when a page or worker of this origin changes the glossary. */
export function watchGlossary(listener: () => void): () => void {
	const channel = new BroadcastChannel(GLOSSARY_CHANNEL);
	channel.onmessage = () => listener();
	return () => channel.close();
}

/** Every term, ordered by site and then source. */
export async function listGlossaryTerms(): Promise<GlossaryTerm[]> {
	return (await open()).getAll('glossary');
}

/** Saves terms, replacing any with the same source and site. */
export async function putGlossaryTerms(terms: readonly GlossaryTerm[]): Promise<void> {
	const transaction = (await open()).transaction('glossary', 'readwrite');
	await Promise.all([...terms.map((term) => transaction.store.put(term)), transaction.done]);
	announceGlossaryChange();
}

export async function deleteGlossaryTerm(key: GlossaryTermKey): Promise<void> {
	await (await open()).delete('glossary', [key.site, key.source]);
	announceGlossaryChange();
}
