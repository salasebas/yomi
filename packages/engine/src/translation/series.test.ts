import { describe, expect, test } from 'bun:test';
import { GlossaryTerm } from './glossary';
import { NO_NOTES } from './notes';
import {
	buildPagePrompt,
	PageAnswerStream,
	parsePageAnswer,
	TranslationFormatError
} from './page-prompt';
import {
	contextFor,
	emptyContext,
	locateSeries,
	needsRefresh,
	recordPage,
	withoutPage
} from './series';

describe('locateSeries', () => {
	test('the series is the path before the first numbered segment', () => {
		expect(locateSeries('https://reader.example/manga/tencho/chapter-12/3?x=1')).toEqual({
			series: 'reader.example/manga/tencho',
			chapter: 'reader.example/manga/tencho/chapter-12/3'
		});
	});
});

describe('contextFor', () => {
	const page = [{ source: 'いいの!?', translation: 'Really?!' }];
	const chapter12 = recordPage(emptyContext(locateSeries('https://r.example/s/chapter-12')), page, {
		summary: 'A girl starts working at a shop.',
		glossary: [{ source: 'メル', target: 'Mel' }]
	});

	test('the next chapter keeps the recent pages', () => {
		const next = contextFor(chapter12, locateSeries('https://r.example/s/chapter-13'));
		expect(next.recentPages).toEqual([page]);
		expect(next.chapter).toBe('r.example/s/chapter-13');
	});

	test('a jump to another chapter drops the recent pages but keeps the summary and glossary', () => {
		const jump = contextFor(chapter12, locateSeries('https://r.example/s/chapter-40'));
		expect(jump.recentPages).toEqual([]);
		expect(jump.summary).toBe('A girl starts working at a shop.');
		expect(jump.glossary).toEqual([{ source: 'メル', target: 'Mel' }]);
	});
});

describe('recordPage', () => {
	test('keeps the last two pages and asks for a refresh every four pages', () => {
		let context = recordPage(emptyContext(locateSeries('https://r.example/s/1')), [], {
			summary: 'Summary',
			glossary: []
		});
		for (let index = 0; index < 4; index++) {
			expect(needsRefresh(context)).toBe(false);
			context = recordPage(context, [{ source: `${index}`, translation: `${index}` }]);
		}
		expect(needsRefresh(context)).toBe(true);
		expect(context.recentPages.map((recent) => recent[0]?.source)).toEqual(['2', '3']);
	});
});

describe('parsePageAnswer', () => {
	test('returns translations in text order whatever order the model used', () => {
		const raw = JSON.stringify({ translations: { '2': 'Hola', '1': ' ¿Sí? ' } });
		expect(parsePageAnswer(raw, ['いいの?', 'こんにちは'], false).translations).toEqual([
			'¿Sí?',
			'Hola'
		]);
	});

	test('reads an answer that opens with the empty think block Qwen3 writes', () => {
		const raw =
			'<think>\n\n</think>\n\n{\n  "translations": {"1": "Don\'t mess with us.", "2": "Ah"}\n}';
		expect(parsePageAnswer(raw, ['舐めんな', 'あっ'], false).translations).toEqual([
			"Don't mess with us.",
			'Ah'
		]);
	});

	test('rejects an answer that leaves a text out', () => {
		const raw = JSON.stringify({ translations: { '1': 'Hola' } });
		expect(() => parsePageAnswer(raw, ['こんにちは', 'あっ'], false)).toThrow(
			TranslationFormatError
		);
	});

	test('rejects a runaway translation but keeps a long one for a short interjection', () => {
		const answer = (translation: string) =>
			JSON.stringify({ translations: { '1': '¡Entendido!', '2': translation } });
		const sources = ['了解した', '至急応援求ム!!'];
		expect(() =>
			parsePageAnswer(answer(`${'¡'.repeat(500)} повреждение!`), sources, false)
		).toThrow(TranslationFormatError);
		expect(
			parsePageAnswer(answer('¡Vaya, vaya, qué interesante!'), ['了解した', 'ほぉ'], false)
		).toEqual({
			translations: ['¡Entendido!', '¡Vaya, vaya, qué interesante!'],
			refresh: undefined
		});
	});

	test('returns the refreshed summary and glossary when asked for them', () => {
		const raw = JSON.stringify({
			translations: { '1': 'Hola' },
			summary: 'S',
			glossary: [{ source: 'メル', target: 'Mel' }]
		});
		expect(parsePageAnswer(raw, ['こんにちは'], true).refresh).toEqual({
			summary: 'S',
			glossary: [{ source: 'メル', target: 'Mel' }]
		});
	});

	test('a streamed answer reports each usable translation once its string closes, however it is split', () => {
		const sources = ['舐めんな', 'あっ', 'えっ', '至急応援求ム!!', 'ほぉ'];
		const raw =
			'<think>\n\n</think>\n\n{"translations": {"1": "Don\'t \\"mess\\" with us.", ' +
			'"2": "Ah\\nah", "3": "  ", "4": "' +
			'¡'.repeat(500) +
			'", "5": " Caf\\u00e9 "}, "summary": "S", "glossary": []}';
		const expected: [number, string][] = [
			[0, 'Don\'t "mess" with us.'],
			[1, 'Ah\nah'],
			[4, 'Café']
		];
		const read = (chunks: readonly string[]) => {
			const reported: [number, string][] = [];
			const stream = new PageAnswerStream(sources, (index, text) => reported.push([index, text]));
			for (const chunk of chunks) stream.write(chunk);
			return reported;
		};
		expect(read([...raw])).toEqual(expected);
		for (let split = 0; split <= raw.length; split++) {
			expect(read([raw.slice(0, split), raw.slice(split)])).toEqual(expected);
		}
	});

	test('a streamed answer reports nothing from where it stops being JSON', () => {
		const reported: number[] = [];
		const prose = new PageAnswerStream(['あっ'], (index) => reported.push(index));
		for (const chunk of ['Sure! ', '{"translations": {"1": "Ah"}}']) prose.write(chunk);
		expect(reported).toEqual([]);

		const broken = new PageAnswerStream(['あっ', 'おっ'], (index) => reported.push(index));
		for (const chunk of ['{"translations": {"1": "Ah", ', ']] ', '"2": "Oh"}}'])
			broken.write(chunk);
		expect(reported).toEqual([0]);
	});

	test('the prompt numbers the texts, its schema requires each one and asks for the summary only on refresh', () => {
		const context = emptyContext(locateSeries('https://r.example/s/1'));
		const prompt = buildPagePrompt({
			texts: ['あ', 'い'],
			target: 'es',
			context,
			refresh: false,
			terms: [],
			notes: NO_NOTES
		});
		expect(prompt.user).toContain('1. あ\n2. い');
		expect(JSON.parse(prompt.schema).properties.translations.required).toEqual(['1', '2']);
		expect(prompt.schema).not.toContain('summary');
		expect(
			buildPagePrompt({
				texts: ['あ'],
				target: 'es',
				context,
				refresh: true,
				terms: [],
				notes: NO_NOTES
			}).schema
		).toContain('summary');
	});
});

describe('the reader glossary and notes in the prompt', () => {
	const location = locateSeries('https://r.example/s/1');
	const terms = [GlossaryTerm.parse({ source: '相川', target: 'Aikawa', note: 'the new member' })];
	const notes = {
		honorifics: 'keep',
		tone: 'casual',
		text: 'Sound effects stay in Japanese.'
	} as const;

	test('the reader term replaces the series glossary entries and previous lines that overlap it', () => {
		const context = recordPage(
			emptyContext(location),
			[
				{ source: '相川さん、おはよう', translation: 'Buenos días, Aikawa-chan' },
				{ source: 'メルだ', translation: '¡Es Mel!' }
			],
			{
				summary: 'S',
				glossary: [
					{ source: '相川さん', target: 'Aikawa-chan' },
					{ source: 'メル', target: 'Mel' }
				]
			}
		);
		const { system } = buildPagePrompt({
			texts: ['相川さん'],
			target: 'es',
			context,
			refresh: false,
			terms,
			notes
		});
		expect(system).toContain('- 相川 → Aikawa (the new member)');
		expect(system).toContain('- メル → Mel');
		expect(system).toContain('メルだ → ¡Es Mel!');
		expect(system).not.toContain('Aikawa-chan');
		expect(system).toContain('Keep Japanese honorifics');
		expect(system).toContain('Sound effects stay in Japanese.');
	});

	test('the system prompt is the same up to the series context while the terms and notes are', () => {
		const first = emptyContext(location);
		const later = recordPage(first, [{ source: '相川さん', translation: 'Aikawa-san' }], {
			summary: 'Two students fill balloons.',
			glossary: []
		});
		const prompt = (context: typeof first, texts: string[]) =>
			buildPagePrompt({ texts, target: 'es', context, refresh: false, terms, notes }).system;
		const before = prompt(first, ['相川さん']);
		const after = prompt(later, ['相川?', 'いいの!?']);
		const prefix = before.slice(0, before.indexOf('the new member)') + 'the new member)'.length);
		expect(after.startsWith(prefix)).toBe(true);
		expect(after).toContain('Story so far');
	});
});

describe('withoutPage', () => {
	test('a page translated again does not see its earlier translation, other pages stay', () => {
		const location = locateSeries('https://r.example/s/1');
		const earlier = [{ source: 'いいの!?', translation: 'Really?!' }];
		const same = [{ source: '相川さん', translation: 'Aikawa-san' }];
		const context = recordPage(recordPage(emptyContext(location), earlier), same);
		expect(withoutPage(context, ['相川さん']).recentPages).toEqual([earlier]);
		expect(withoutPage(context, ['相川さん', 'いいの!?']).recentPages).toEqual([earlier, same]);
	});
});

test('streaming and final checks allow a long glossary expansion only for the matching text', () => {
	const target = 'The Grand Master of the Royal Order of the Silver Moon';
	const terms = [GlossaryTerm.parse({ source: '枢', target })];
	const answer = JSON.stringify({ translations: { 1: target } });
	const streamed: string[] = [];
	new PageAnswerStream(['枢'], (_, text) => streamed.push(text), terms).write(answer);
	expect(streamed).toEqual([target]);
	expect(parsePageAnswer(answer, ['枢'], false, terms).translations).toEqual([target]);
	expect(() => parsePageAnswer(answer, ['月'], false, terms)).toThrow(TranslationFormatError);
});
