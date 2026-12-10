import { describe, expect, test } from 'bun:test';
import { archiveEntryName, archiveName, fileStem } from './page-files';

describe('archiveEntryName', () => {
	test('numbers the pages so a file list sorts them in reading order', () => {
		const names = Array.from({ length: 12 }, (_, index) =>
			archiveEntryName(index, 12, `https://cdn.example/chapter/${index}.jpg`)
		);
		expect(names.toSorted()).toEqual(names);
		expect(names[0]).toBe('01-0.png');
		expect(names[11]).toBe('12-11.png');
	});
});

describe('fileStem', () => {
	test('keeps a decoded Japanese file name without its extension or query', () => {
		expect(fileStem('https://cdn.example/%E7%AC%AC1%E8%A9%B1.webp?width=1200')).toBe('第1話');
	});

	test('replaces the characters a file system reserves', () => {
		expect(fileStem('https://cdn.example/a%3Ab%2Ac%7Cd.png')).toBe('a-b-c-d');
	});

	test('falls back to page when the URL names no file', () => {
		expect(fileStem('https://reader.example/chapter/12/')).toBe('page');
		expect(fileStem('data:image/png;base64,AAAA')).toBe('page');
	});
});

describe('archiveName', () => {
	test('names the ZIP after the host when the page has no title', () => {
		expect(archiveName('  ', 'reader.example')).toBe('reader.example.zip');
	});
});
