import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'bun:test';
import { emptyContext } from '../translation/series';
import {
	countCachedPages,
	forgetExpiredPages,
	getCachedPage,
	getSeriesContext,
	putCachedPage,
	readHistory,
	type CachedPage
} from './database';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 9, 12);

function deleteDatabase(): Promise<void> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.deleteDatabase('yomi');
		request.onsuccess = () => resolve();
		request.onerror = () => reject(request.error);
	});
}

function page(changes: Partial<CachedPage>): CachedPage {
	return {
		imageUrl: 'https://cdn.example.com/1.jpg',
		target: 'en',
		pageUrl: 'https://example.com/manga/1',
		pageTitle: 'Chapter 1',
		savedAt: NOW,
		width: 10,
		height: 10,
		regions: [],
		...changes
	};
}

beforeEach(deleteDatabase);

test('lets another context delete the database while a connection is open', async () => {
	await putCachedPage(page({}));
	await deleteDatabase();
	expect(await getCachedPage(page({}).imageUrl, 'en')).toBeUndefined();
});

test('forgets the pages saved longer ago than the lifetime the user chose', async () => {
	await putCachedPage(page({ imageUrl: 'https://cdn.example.com/old.jpg', savedAt: NOW - DAY_MS }));
	await putCachedPage(
		page({ imageUrl: 'https://cdn.example.com/new.jpg', savedAt: NOW - DAY_MS + 1 })
	);

	await forgetExpiredPages('forever', NOW);
	expect(await countCachedPages()).toBe(2);

	await forgetExpiredPages('day', NOW);
	expect(await getCachedPage('https://cdn.example.com/old.jpg', 'en')).toBeUndefined();
	expect(await getCachedPage('https://cdn.example.com/new.jpg', 'en')).toBeDefined();
});

test('lists each run of translations on one page once, newest first', async () => {
	const chapter1 = { pageUrl: 'https://example.com/manga/1', pageTitle: 'Chapter 1' };
	const chapter2 = { pageUrl: 'https://example.com/manga/2', pageTitle: 'Chapter 2' };
	await putCachedPage(
		page({ ...chapter1, imageUrl: 'https://cdn.example.com/1a.jpg', savedAt: 1 })
	);
	await putCachedPage(
		page({ ...chapter1, imageUrl: 'https://cdn.example.com/1b.jpg', savedAt: 2 })
	);
	await putCachedPage(
		page({ ...chapter1, imageUrl: 'https://cdn.example.com/1b.jpg', target: 'es', savedAt: 3 })
	);
	await putCachedPage(
		page({ ...chapter2, imageUrl: 'https://cdn.example.com/2a.jpg', savedAt: 4 })
	);
	await putCachedPage(
		page({ ...chapter1, imageUrl: 'https://cdn.example.com/1c.jpg', savedAt: 5 })
	);

	expect(await readHistory(10)).toEqual({
		entries: [
			{ ...chapter1, savedAt: 5, images: 1 },
			{ ...chapter2, savedAt: 4, images: 1 },
			{ ...chapter1, savedAt: 3, images: 2 }
		],
		more: false
	});
	expect(await readHistory(2)).toEqual({
		entries: [
			{ ...chapter1, savedAt: 5, images: 1 },
			{ ...chapter2, savedAt: 4, images: 1 }
		],
		more: true
	});
});

test('drops the pages of version 1, which have no page to list, and keeps the series', async () => {
	const series = emptyContext({ series: 'example.com/manga', chapter: 'example.com/manga/1' });
	await new Promise<void>((resolve, reject) => {
		const request = indexedDB.open('yomi', 1);
		request.onupgradeneeded = () => {
			const db = request.result;
			db.createObjectStore('pages', { keyPath: ['imageUrl', 'target'] }).put({
				imageUrl: 'https://cdn.example.com/1.jpg',
				target: 'en',
				savedAt: 1,
				width: 10,
				height: 10,
				regions: []
			});
			db.createObjectStore('series', { keyPath: 'series' }).put(series);
		};
		request.onsuccess = () => {
			request.result.close();
			resolve();
		};
		request.onerror = () => reject(request.error);
	});

	expect(await countCachedPages()).toBe(0);
	expect(await getSeriesContext(series.series)).toEqual(series);
	await putCachedPage(page({}));
	expect(await readHistory(10)).toEqual({
		entries: [{ pageUrl: page({}).pageUrl, pageTitle: 'Chapter 1', savedAt: NOW, images: 1 }],
		more: false
	});
});
