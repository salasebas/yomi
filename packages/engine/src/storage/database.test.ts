import 'fake-indexeddb/auto';
import { afterEach, expect, test } from 'bun:test';
import { openDB } from 'idb';
import { getCachedPage, putCachedPage } from './database';

function deleteDatabase(): Promise<void> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.deleteDatabase('yomi');
		request.onsuccess = () => resolve();
		request.onerror = () => reject(request.error);
	});
}

afterEach(deleteDatabase);

const page = {
	imageUrl: 'https://example.com/1.jpg',
	source: 'ja',
	target: 'en',
	savedAt: 1,
	width: 10,
	height: 10,
	regions: []
} as const;

test('lets another context delete the database while a connection is open', async () => {
	await putCachedPage(page);
	await deleteDatabase();
	expect(await getCachedPage(page.imageUrl, 'ja', 'en')).toBeUndefined();
});

test('keeps a page saved by the Japanese-only version as a Japanese page', async () => {
	const { source: _, ...japaneseOnly } = page;
	const v1 = await openDB('yomi', 1, {
		upgrade(db) {
			db.createObjectStore('pages', { keyPath: ['imageUrl', 'target'] });
			db.createObjectStore('series', { keyPath: 'series' });
		}
	});
	await v1.put('pages', japaneseOnly);
	v1.close();
	expect(await getCachedPage(page.imageUrl, 'ja', 'en')).toEqual(page);
	expect(await getCachedPage(page.imageUrl, 'ko', 'en')).toBeUndefined();
});
