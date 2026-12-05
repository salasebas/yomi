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
