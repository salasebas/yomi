import { describe, expect, test } from 'bun:test';
import { chapterBatches, mergeNotes, type ChapterNotes } from './chapter';
import { buildChapterPrompt } from './chapter-prompt';
import { buildPagePrompt } from './page-prompt';
import { emptyContext, locateSeries, recordPage } from './series';

describe('chapterBatches', () => {
	test('fills each batch up to 800 characters in reading order and continues a page in the next', () => {
		const pages = [
			['あ'.repeat(500)],
			['い'.repeat(200), 'う'.repeat(200)],
			[],
			['え'.repeat(900)]
		];
		const batches = chapterBatches(pages);
		expect(batches.map((batch) => batch.map(({ page, text }) => [page, text.length]))).toEqual([
			[
				[1, 500],
				[2, 200]
			],
			[[2, 200]],
			[[4, 800]]
		]);
	});
});

describe('mergeNotes', () => {
	const notes: ChapterNotes = {
		summary: 'Mizuki asks Aikawa to help her club.',
		characters: [{ source: '相川', target: 'Aikawa', note: 'Boy, rude, speaks roughly' }],
		glossary: [{ source: '風船', target: 'globo' }]
	};
	const lines = [
		{ page: 1, text: '部長の園山みずきです!' },
		{ page: 1, text: 'カメラを宇宙に上げるんです!!' }
	];

	test('keeps what the model left out and the summary when it wrote none', () => {
		const merged = mergeNotes(
			notes,
			{
				summary: ' ',
				characters: [
					{ source: ' 園山みずき ', target: 'Mizuki Sonoyama', note: 'Girl, club head' }
				],
				glossary: []
			},
			lines
		);
		expect(merged).toEqual({
			summary: 'Mizuki asks Aikawa to help her club.',
			characters: [
				{ source: '相川', target: 'Aikawa', note: 'Boy, rude, speaks roughly' },
				{ source: '園山みずき', target: 'Mizuki Sonoyama', note: 'Girl, club head' }
			],
			glossary: [{ source: '風船', target: 'globo' }]
		});
	});

	test('drops a line of dialogue, a term the pages do not hold, a name used as a term, and an entry without a translation', () => {
		const merged = mergeNotes(
			notes,
			{
				summary: 'They plan to send a camera into space.',
				characters: [
					{ source: '部長', target: '', note: '' },
					{ source: 'カメラを宇宙に上げるんです', target: 'We send a camera to space', note: '' }
				],
				glossary: [
					{ source: '相川', target: 'Aikawa' },
					{ source: 'helium', target: 'helio' },
					{ source: 'カメラ', target: 'cámara' }
				]
			},
			[...lines, { page: 2, text: '相川さん!' }]
		);
		expect(merged.characters.map(({ source }) => source)).toEqual(['相川']);
		expect(merged.glossary).toEqual([
			{ source: '風船', target: 'globo' },
			{ source: 'カメラ', target: 'cámara' }
		]);
	});
});

describe('chapter prompts', () => {
	const chapter: ChapterNotes = {
		summary: 'Siora, a blind bodyguard, arrives in a mafia town.',
		characters: [{ source: 'シオラ', target: 'Siora', note: 'Blind woman, polite' }],
		glossary: [{ source: '閉じ眼', target: 'ojos cerrados' }]
	};

	test('a page of a prepared chapter gets its notes instead of the series summary and glossary', () => {
		const series = recordPage(
			emptyContext(locateSeries('https://r.example/s/chapter-3')),
			[{ source: 'ん?', translation: '¿Eh?' }],
			{ summary: 'Chapter 9 spoilers.', glossary: [{ source: 'シオラ', target: 'Shiora' }] }
		);
		const prompt = buildPagePrompt({
			texts: ['あ'],
			target: 'es',
			context: series,
			chapter,
			refresh: false
		});
		expect(prompt.system).toContain('- シオラ → Siora: Blind woman, polite');
		expect(prompt.system).toContain('- 閉じ眼 → ojos cerrados');
		expect(prompt.system).not.toContain('Chapter 9 spoilers.');
		expect(prompt.system).not.toContain('Shiora');
		expect(prompt.system).toContain('ん? → ¿Eh?');
	});

	test('a preparation request shows the notes so far and labels each page', () => {
		const prompt = buildChapterPrompt({
			lines: [
				{ page: 3, text: 'マフィア' },
				{ page: 3, text: 'あっ' },
				{ page: 4, text: '女か?' }
			],
			notes: chapter,
			target: 'es'
		});
		expect(prompt.user).toContain('- シオラ → Siora: Blind woman, polite');
		expect(prompt.user).toContain('Page 3:\n- マフィア\n- あっ\nPage 4:\n- 女か?');
	});
});
