import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'bun:test';
import type { PageRegion } from '../pipeline';
import { emptyContext, withSeriesContext } from '../translation/series';
import {
	countCachedPages,
	forgetExpired,
	forgetHistoryEntry,
	getCachedPage,
	getSeriesContext,
	imageKey,
	putCachedPage,
	putEditedPage,
	putSeriesContext,
	readHistory,
	restoreHistoryEntry,
	type CachedPage,
	type SavedSeries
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
		imageKey: 'https://cdn.example.com/1.jpg',
		target: 'en',
		pageUrl: 'https://example.com/manga/1',
		pageTitle: 'Chapter 1',
		savedAt: NOW,
		width: 10,
		height: 10,
		regions: [],
		bubblesOnly: false,
		...changes
	};
}

function series(key: string, savedAt: number): SavedSeries {
	return { ...emptyContext({ series: key, chapter: `${key}/1` }), savedAt };
}

beforeEach(deleteDatabase);

test('lets another context delete the database while a connection is open', async () => {
	await putCachedPage(page({}), { discardEdits: false });
	await deleteDatabase();
	expect(await getCachedPage(page({}).imageKey, 'en', false)).toBeUndefined();
});

test('forgets the pages and series saved longer ago than the lifetime the user chose', async () => {
	await putCachedPage(
		page({ imageKey: 'https://cdn.example.com/old.jpg', savedAt: NOW - DAY_MS }),
		{ discardEdits: false }
	);
	await putCachedPage(
		page({ imageKey: 'https://cdn.example.com/new.jpg', savedAt: NOW - DAY_MS + 1 }),
		{ discardEdits: false }
	);
	await putSeriesContext(series('example.com/old', NOW - DAY_MS));
	await putSeriesContext(series('example.com/new', NOW - DAY_MS + 1));

	await forgetExpired('forever', NOW);
	expect(await countCachedPages()).toBe(2);
	expect(await getSeriesContext('example.com/old')).toBeDefined();

	await forgetExpired('day', NOW);
	expect(await getCachedPage('https://cdn.example.com/old.jpg', 'en', false)).toBeUndefined();
	expect(await getCachedPage('https://cdn.example.com/new.jpg', 'en', false)).toBeDefined();
	expect(await getSeriesContext('example.com/old')).toBeUndefined();
	expect(await getSeriesContext('example.com/new')).toBeDefined();
});

test('lists each run of translations on one page once, newest first', async () => {
	const chapter1 = { pageUrl: 'https://example.com/manga/1', pageTitle: 'Chapter 1' };
	const chapter2 = { pageUrl: 'https://example.com/manga/2', pageTitle: 'Chapter 2' };
	await putCachedPage(
		page({ ...chapter1, imageKey: 'https://cdn.example.com/1a.jpg', savedAt: 1 }),
		{ discardEdits: false }
	);
	await putCachedPage(
		page({ ...chapter1, imageKey: 'https://cdn.example.com/1b.jpg', savedAt: 2 }),
		{ discardEdits: false }
	);
	await putCachedPage(
		page({ ...chapter1, imageKey: 'https://cdn.example.com/1b.jpg', target: 'es', savedAt: 3 }),
		{ discardEdits: false }
	);
	await putCachedPage(
		page({ ...chapter2, imageKey: 'https://cdn.example.com/2a.jpg', savedAt: 4 }),
		{ discardEdits: false }
	);
	await putCachedPage(
		page({ ...chapter1, imageKey: 'https://cdn.example.com/1c.jpg', savedAt: 5 }),
		{ discardEdits: false }
	);

	expect(await readHistory(10)).toEqual({
		entries: [
			{ ...chapter1, firstSavedAt: 5, savedAt: 5, images: 1 },
			{ ...chapter2, firstSavedAt: 4, savedAt: 4, images: 1 },
			{ ...chapter1, firstSavedAt: 1, savedAt: 3, images: 2 }
		],
		more: false
	});
	expect(await readHistory(2)).toEqual({
		entries: [
			{ ...chapter1, firstSavedAt: 5, savedAt: 5, images: 1 },
			{ ...chapter2, firstSavedAt: 4, savedAt: 4, images: 1 }
		],
		more: true
	});
});

test('deletes one history entry and its series, leaving a later visit to the page, and undoes it', async () => {
	const chapter1 = { pageUrl: 'https://example.com/manga/1', pageTitle: 'Chapter 1' };
	const chapter2 = { pageUrl: 'https://other.example/comic/2', pageTitle: 'Chapter 2' };
	await putSeriesContext(series('example.com/manga', 4));
	await putSeriesContext(series('nano:es:example.com/manga', 3));
	await putSeriesContext(series('other.example/comic', 3));
	await putCachedPage(
		page({ ...chapter1, imageKey: 'https://cdn.example.com/1a.jpg', savedAt: 1 }),
		{ discardEdits: false }
	);
	await putCachedPage(
		page({ ...chapter1, imageKey: 'https://cdn.example.com/1b.jpg', savedAt: 2 }),
		{ discardEdits: false }
	);
	await putCachedPage(
		page({ ...chapter2, imageKey: 'https://cdn.example.com/2a.jpg', savedAt: 3 }),
		{ discardEdits: false }
	);
	await putCachedPage(
		page({ ...chapter1, imageKey: 'https://cdn.example.com/1c.jpg', savedAt: 4 }),
		{ discardEdits: false }
	);
	const before = await readHistory(10);
	const firstVisit = before.entries[2];
	if (!firstVisit) throw new Error('The first visit is missing from the history');

	const forgotten = await forgetHistoryEntry(firstVisit);
	expect(await getSeriesContext('nano:es:example.com/manga')).toBeUndefined();

	expect((await readHistory(10)).entries).toEqual(before.entries.slice(0, 2));
	expect(await getSeriesContext('example.com/manga')).toBeUndefined();
	expect(await getSeriesContext('other.example/comic')).toBeDefined();
	await restoreHistoryEntry(forgotten);
	expect(await getSeriesContext('nano:es:example.com/manga')).toEqual(
		series('nano:es:example.com/manga', 3)
	);
	expect(await readHistory(10)).toEqual(before);
	expect(await getSeriesContext('example.com/manga')).toEqual(series('example.com/manga', 4));
});

test('saves a data: image under the hash of its URL, never the image itself', async () => {
	expect(await imageKey('data:image/png;base64,iVBORw0KGgo=')).toBe(
		'sha256:e1e10747c2374f621aa59fefede6ef99dc6acdb41b267ab4af408d5529f89ea8'
	);
	expect(await imageKey('https://cdn.example.com/1.jpg')).toBe('https://cdn.example.com/1.jpg');
});

test('drops version 1 pages without a referring URL and series without a save time', async () => {
	const v1Series = emptyContext({ series: 'example.com/manga', chapter: 'example.com/manga/1' });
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
			db.createObjectStore('series', { keyPath: 'series' }).put(v1Series);
		};
		request.onsuccess = () => {
			request.result.close();
			resolve();
		};
		request.onerror = () => reject(request.error);
	});

	expect(await countCachedPages()).toBe(0);
	expect(await getSeriesContext(v1Series.series)).toBeUndefined();
	await putCachedPage(page({}), { discardEdits: false });
	expect(await readHistory(10)).toEqual({
		entries: [
			{
				pageUrl: page({}).pageUrl,
				pageTitle: 'Chapter 1',
				firstSavedAt: NOW,
				savedAt: NOW,
				images: 1
			}
		],
		more: false
	});
});

const box = { x1: 0, y1: 0, x2: 5, y2: 5 };
const speech: PageRegion = {
	kind: 'bubble',
	bubble: box,
	texts: [box],
	source: 'なに',
	translation: 'What'
};
const soundEffect: PageRegion = {
	kind: 'free',
	texts: [{ x1: box.x1, y1: box.y2 + 5, x2: box.x2, y2: box.y2 + 15 }],
	source: 'ドン',
	translation: 'Boom'
};

test('a page saved with all regions answers a bubbles-only job without its free text', async () => {
	await putCachedPage(page({ regions: [speech, soundEffect] }), { discardEdits: false });
	expect((await getCachedPage(page({}).imageKey, 'en', true))?.regions).toEqual([speech]);
	expect((await getCachedPage(page({}).imageKey, 'en', false))?.regions).toEqual([
		speech,
		soundEffect
	]);
});

test('a page saved with bubbles only does not answer a job that wants every text', async () => {
	await putCachedPage(page({ regions: [speech], bubblesOnly: true }), { discardEdits: false });
	expect(await getCachedPage(page({}).imageKey, 'en', false)).toBeUndefined();
	expect((await getCachedPage(page({}).imageKey, 'en', true))?.regions).toEqual([speech]);
});

test('a shared CDN image only reuses a translation on its original site', async () => {
	const saved = page({});
	await putCachedPage(saved, { discardEdits: false });
	expect(
		await getCachedPage(saved.imageKey, 'en', false, 'https://other.example/manga')
	).toBeUndefined();
	expect(await getCachedPage(saved.imageKey, 'en', false, 'https://example.com/manga/2')).toEqual(
		saved
	);
});

test('a page edited by hand answers on every site and with free text on, so no visit replaces it', async () => {
	await putEditedPage(page({ regions: [speech], bubblesOnly: true }));
	expect(
		await getCachedPage(page({}).imageKey, 'en', false, 'https://other.example/manga')
	).toMatchObject({ regions: [speech], edited: true });
});

test('editing a page with bubbles only keeps the free text saved with it', async () => {
	await putCachedPage(page({ regions: [speech, soundEffect] }), { discardEdits: false });
	const fixed = { ...speech, translation: 'What?!' };
	await putEditedPage(page({ regions: [fixed], bubblesOnly: true }));
	expect((await getCachedPage(page({}).imageKey, 'en', true))?.regions).toEqual([fixed]);
	const whole = await getCachedPage(page({}).imageKey, 'en', false);
	expect(whole?.regions).toHaveLength(2);
	expect(whole?.regions).toContainEqual(soundEffect);
});

test('a bubble drawn over hidden free text takes its place', async () => {
	await putCachedPage(page({ regions: [speech, soundEffect] }), { discardEdits: false });
	const [text] = soundEffect.texts;
	if (!text) throw new Error('The sound effect needs a text box');
	const drawnBox = { x1: text.x1 - 1, y1: text.y1 - 1, x2: text.x2 + 1, y2: text.y2 + 1 };
	const drawn: PageRegion = {
		kind: 'bubble',
		bubble: drawnBox,
		texts: [drawnBox],
		source: soundEffect.source,
		translation: 'Thud'
	};
	await putEditedPage(page({ regions: [speech, drawn], bubblesOnly: true }));
	expect((await getCachedPage(page({}).imageKey, 'en', false))?.regions).toEqual([speech, drawn]);
});

test('a translation replaces a page edited by hand only when the user discards the edits', async () => {
	const edited = { ...speech, translation: 'What?!' };
	const translated = page({ regions: [speech] });
	await putEditedPage(page({ regions: [edited] }));
	await putCachedPage(translated, { discardEdits: false });
	expect((await getCachedPage(translated.imageKey, 'en', false))?.regions).toEqual([edited]);
	await putCachedPage(translated, { discardEdits: true });
	expect((await getCachedPage(translated.imageKey, 'en', false))?.regions).toEqual([speech]);
});

test('a bubble translated again sees earlier pages without its own page, and records nothing', async () => {
	const location = { series: 'example.com/story', chapter: 'example.com/story/1' };
	const earlier = [{ source: 'はい', translation: 'Yes' }];
	const samePage = [{ source: 'なに', translation: 'What' }];
	const stored = {
		...emptyContext(location),
		recentPages: [earlier, samePage],
		savedAt: NOW
	};
	await putSeriesContext(stored);
	const { bubble } = withSeriesContext(
		location,
		'en',
		{
			async translatePage() {
				throw new Error('Not asked for');
			},
			async translateBubble({ context }) {
				expect(context.recentPages).toEqual([earlier]);
				return 'Huh?';
			}
		},
		false
	);
	expect(await bubble({ texts: ['なに', '猫'], translations: ['What', 'Cat'], index: 0 })).toBe(
		'Huh?'
	);
	expect(await getSeriesContext(location.series)).toEqual(stored);
});

test('the shared translator keeps repeated dialogue in both the request and saved history', async () => {
	const location = { series: 'example.com/story', chapter: 'example.com/story/1' };
	const seen: number[] = [];
	const { page: translate } = withSeriesContext(
		location,
		'en',
		{
			async translatePage({ context }) {
				seen.push(context.recentPages.length);
				return { translations: ['Yes'] };
			},
			async translateBubble() {
				throw new Error('Not asked for');
			}
		},
		false
	);
	await translate(['はい'], () => {});
	await translate(['はい'], () => {});
	expect(seen).toEqual([0, 1]);
	expect((await getSeriesContext(location.series))?.recentPages).toHaveLength(2);
});
