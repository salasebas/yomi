import 'fake-indexeddb/auto';
import { expect, test } from 'bun:test';
import { deleteDB, openDB } from 'idb';
import { GlossaryTerm } from '../translation/glossary';
import { deleteGlossaryTerm, getCachedPage, listGlossaryTerms, putGlossaryTerms } from './database';

const page = {
	imageUrl: 'https://example.com/1.jpg',
	target: 'en',
	savedAt: 1,
	width: 10,
	height: 10,
	regions: []
} as const;

test('a database from before the glossary keeps its translations and gains the glossary', async () => {
	await deleteDB('yomi');
	const before = await openDB('yomi', 1, {
		upgrade(db) {
			db.createObjectStore('pages', { keyPath: ['imageUrl', 'target'] });
			db.createObjectStore('series', { keyPath: 'series' });
		}
	});
	await before.put('pages', page);
	before.close();

	expect(await getCachedPage(page.imageUrl, 'en')).toEqual(page);
	const global = GlossaryTerm.parse({ source: '相川', target: 'Aikawa' });
	const site = GlossaryTerm.parse({ source: '相川', target: 'Aikawa-san', site: 'r.example' });
	await putGlossaryTerms([global, site]);
	await putGlossaryTerms([{ ...global, target: 'Aikawa!' }]);
	expect(await listGlossaryTerms()).toEqual([{ ...global, target: 'Aikawa!' }, site]);
	await deleteGlossaryTerm(site);
	expect(await listGlossaryTerms()).toEqual([{ ...global, target: 'Aikawa!' }]);
});
