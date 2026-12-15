import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'bun:test';
import { openDB } from 'idb';
import type { PageRegion } from '../pipeline';
import {
	countCachedPages,
	getChapterContext,
	putChapterContext,
	getCachedPage,
	putCachedPage
} from './database';

function deleteDatabase(): Promise<void> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.deleteDatabase('yomi');
		request.onsuccess = () => resolve();
		request.onerror = () => reject(request.error);
	});
}

beforeEach(deleteDatabase);

const box = { x1: 0, y1: 0, x2: 5, y2: 5 };
const speech: PageRegion = {
	kind: 'bubble',
	bubble: box,
	texts: [box],
	source: 'なに',
	translation: 'What'
};
const soundEffect: PageRegion = { kind: 'free', texts: [box], source: 'ドン', translation: 'Boom' };
const page = {
	imageUrl: 'https://example.com/1.jpg',
	target: 'en',
	savedAt: 1,
	width: 10,
	height: 10,
	regions: [speech, soundEffect]
} as const;

test('lets another context delete the database while a connection is open', async () => {
	await putCachedPage({ ...page, bubblesOnly: false });
	await deleteDatabase();
	expect(await getCachedPage(page.imageUrl, 'en', false)).toBeUndefined();
});

test('a page saved before the bubbles-only setting answers a bubbles-only job without its free text', async () => {
	await countCachedPages();
	const db = await openDB('yomi');
	await db.put('pages', page);
	db.close();
	expect((await getCachedPage(page.imageUrl, 'en', true))?.regions).toEqual([speech]);
	expect((await getCachedPage(page.imageUrl, 'en', false))?.regions).toEqual([speech, soundEffect]);
});

test('a page saved with bubbles only does not answer a job that wants every text', async () => {
	await putCachedPage({ ...page, regions: [speech], bubblesOnly: true });
	expect(await getCachedPage(page.imageUrl, 'en', false)).toBeUndefined();
	expect((await getCachedPage(page.imageUrl, 'en', true))?.regions).toEqual([speech]);
});

test('keeps the saved translations when the chapter contexts arrive', async () => {
	const page = {
		imageUrl: 'https://example.com/2.jpg',
		target: 'es',
		savedAt: 1,
		width: 10,
		height: 10,
		regions: []
	} as const;
	const version1 = await openDB('yomi', 1, {
		upgrade(db) {
			db.createObjectStore('pages', { keyPath: ['imageUrl', 'target'] });
			db.createObjectStore('series', { keyPath: 'series' });
		}
	});
	await version1.put('pages', page);
	version1.close();

	expect(await getCachedPage(page.imageUrl, 'es', false)).toEqual({ ...page, bubblesOnly: false });
	const chapter = {
		chapter: 'https://r.example/playground?series=balloon_dream',
		target: 'es',
		summary: 'The club plans to launch a camera.',
		characters: [],
		glossary: [],
		pageCount: 2,
		pagesRead: 1,
		preparedAt: 1
	} as const;
	await putChapterContext(chapter);
	const other = 'https://r.example/playground?series=tencho_isoro';
	expect(await getChapterContext(other, 'es')).toBeUndefined();
	await putChapterContext({ ...chapter, chapter: other, summary: 'A shop gets a new employee.' });
	await expect(putChapterContext({ ...chapter, summary: ' ' })).rejects.toThrow('no chapter notes');
	expect(await getChapterContext(chapter.chapter + '#page-2', 'es')).toEqual(chapter);
	expect(await getChapterContext(chapter.chapter, 'en')).toBeUndefined();
});
