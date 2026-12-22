import 'fake-indexeddb/auto';
import { expect, test } from 'bun:test';
import { deleteDB, openDB } from 'idb';
import { GlossaryTerm } from '../translation/glossary';
import { deleteGlossaryTerm, getCachedPage, listGlossaryTerms, putGlossaryTerms } from './database';

const page = {
	pageUrl: 'https://example.com',
	pageTitle: 'Chapter',
	bubblesOnly: false,
	imageKey: 'https://example.com/1.jpg',
	target: 'en',
	savedAt: 1,
	width: 10,
	height: 10,
	regions: []
} as const;

test('a database from before the glossary keeps its translations and gains the glossary', async () => {
	await deleteDB('yomi');
	const before = await openDB('yomi', 3, {
		upgrade(db) {
			db.createObjectStore('pages', { keyPath: ['imageKey', 'target'] }).createIndex(
				'savedAt',
				'savedAt'
			);
			db.createObjectStore('series', { keyPath: 'series' }).createIndex('savedAt', 'savedAt');
		}
	});
	await before.put('pages', page);
	before.close();

	expect(await getCachedPage(page.imageKey, 'en', false)).toEqual(page);
	const global = GlossaryTerm.parse({ source: '相川', target: 'Aikawa' });
	const site = GlossaryTerm.parse({ source: '相川', target: 'Aikawa-san', site: 'r.example' });
	await putGlossaryTerms([global, site]);
	await putGlossaryTerms([{ ...global, target: 'Aikawa!' }]);
	expect(await listGlossaryTerms()).toEqual([{ ...global, target: 'Aikawa!' }, site]);
	await deleteGlossaryTerm(site);
	expect(await listGlossaryTerms()).toEqual([{ ...global, target: 'Aikawa!' }]);
});

test('upgrading the earlier glossary build preserves manually saved terms', async () => {
	await deleteDB('yomi');
	const before = await openDB('yomi', 2, {
		upgrade(db) {
			db.createObjectStore('pages', { keyPath: ['imageUrl', 'target'] });
			db.createObjectStore('series', { keyPath: 'series' });
			db.createObjectStore('glossary', { keyPath: ['site', 'source'] });
		}
	});
	const term = GlossaryTerm.parse({ source: '相川', target: 'Haruka' });
	await before.put('glossary', term);
	before.close();
	expect(await listGlossaryTerms()).toEqual([term]);
});
