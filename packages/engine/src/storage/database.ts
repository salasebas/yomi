import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { TranslatedPage } from '../pipeline';
import type { TargetLanguage } from '../translation/languages';
import type { GlossaryTerm, GlossaryTermKey } from '../translation/glossary';
import type { SeriesContext } from '../translation/series';

/** A translated page: boxes, source text and translations, never the image itself. */
export interface CachedPage extends TranslatedPage {
	readonly imageUrl: string;
	readonly target: TargetLanguage;
	readonly savedAt: number;
}

interface YomiDatabase extends DBSchema {
	pages: { key: [string, TargetLanguage]; value: CachedPage };
	series: { key: string; value: SeriesContext };
	glossary: { key: [string, string]; value: GlossaryTerm };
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
			if (oldVersion < 2) db.createObjectStore('glossary', { keyPath: ['site', 'source'] });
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

/** Tells every page and worker of this origin that the glossary changed. */
const GLOSSARY_CHANNEL = 'yomi:glossary';

function announceGlossaryChange(): void {
	const channel = new BroadcastChannel(GLOSSARY_CHANNEL);
	channel.postMessage('changed');
	channel.close();
}

/** Calls `listener` when another page or worker of this origin changes the glossary. */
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
