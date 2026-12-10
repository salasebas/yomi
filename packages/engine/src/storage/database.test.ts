import 'fake-indexeddb/auto';
import { expect, test } from 'bun:test';
import { getCachedPage, putCachedPage } from './database';

function deleteDatabase(): Promise<void> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.deleteDatabase('yomi');
		request.onsuccess = () => resolve();
		request.onerror = () => reject(request.error);
	});
}

test('lets another context delete the database while a connection is open', async () => {
	const page = {
		imageUrl: 'https://example.com/1.jpg',
		target: 'en',
		savedAt: 1,
		width: 10,
		height: 10,
		regions: []
	} as const;
	await putCachedPage(page);
	await deleteDatabase();
	expect(await getCachedPage(page.imageUrl, 'en')).toBeUndefined();
});

test('saves a page read from a data: URL under its digest, not the URL', async () => {
	const imageUrl = `data:image/png;base64,${'A'.repeat(4096)}`;
	const page = { imageUrl, target: 'en', savedAt: 1, width: 10, height: 10, regions: [] } as const;
	await putCachedPage(page);
	expect(await getCachedPage(imageUrl, 'en')).toMatchObject({ width: 10, height: 10 });
	expect(await getCachedPage(`data:image/png;base64,${'B'.repeat(4096)}`, 'en')).toBeUndefined();
	const [key] = await new Promise<IDBValidKey[]>((resolve, reject) => {
		const request = indexedDB.open('yomi');
		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			const keys = request.result.transaction('pages').objectStore('pages').getAllKeys();
			keys.onsuccess = () => {
				request.result.close();
				resolve(keys.result);
			};
		};
	});
	expect(key).toEqual([expect.stringMatching(/^sha256:[0-9a-f]{64}$/), 'en']);
});
