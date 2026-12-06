import { describe, expect, test } from 'bun:test';
import { buildPagePrompt, parsePageAnswer, TranslationFormatError } from './page-prompt';
import { contextFor, emptyContext, locateSeries, needsRefresh, recordPage } from './series';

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
	test('returns one trimmed translation per numbered line', () => {
		expect(parsePageAnswer('1.  ¿Sí? \n2. Hola', ['いいの?', 'こんにちは'], false)).toEqual({
			translations: ['¿Sí?', 'Hola'],
			refresh: undefined
		});
	});

	test('reads an answer that opens with the empty think block Qwen3 writes', () => {
		const raw = "<think>\n\n</think>\n\n1. Don't mess with us.\n2. Ah";
		expect(parsePageAnswer(raw, ['舐めんな', 'あっ'], false).translations).toEqual([
			"Don't mess with us.",
			'Ah'
		]);
	});

	test('rejects an answer that leaves a text out', () => {
		for (const raw of ['1. Hola', '1. Hola\n2. ', '1. Hola\n3. Ah']) {
			expect(() => parsePageAnswer(raw, ['こんにちは', 'あっ'], false)).toThrow(
				TranslationFormatError
			);
		}
		const json = JSON.stringify({ translations: { '1': 'Hola' }, summary: 'S', glossary: [] });
		expect(() => parsePageAnswer(json, ['こんにちは', 'あっ'], true)).toThrow(
			TranslationFormatError
		);
	});

	test('rejects a runaway translation but keeps a long one for a short interjection', () => {
		const answer = (translation: string) => `1. ¡Entendido!\n2. ${translation}`;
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

	test('returns the translations in text order with the refreshed summary and glossary', () => {
		const raw = JSON.stringify({
			translations: { '2': 'Hola', '1': ' ¿Sí? ' },
			summary: 'S',
			glossary: [{ source: 'メル', target: 'Mel' }]
		});
		expect(parsePageAnswer(raw, ['いいの?', 'こんにちは'], true)).toEqual({
			translations: ['¿Sí?', 'Hola'],
			refresh: { summary: 'S', glossary: [{ source: 'メル', target: 'Mel' }] }
		});
	});

	test('the prompt numbers the texts and asks for lines, or for JSON with the summary on refresh', () => {
		const context = emptyContext(locateSeries('https://r.example/s/1'));
		const prompt = buildPagePrompt({ texts: ['あ', 'い'], target: 'es', context, refresh: false });
		expect(prompt.user).toBe('1. あ\n2. い');
		expect(prompt.format).toEqual({
			type: 'grammar',
			grammar: 'root ::= "1. " line "\\n" "2. " line\nline ::= [^\\n]+'
		});
		const refresh = buildPagePrompt({ texts: ['あ'], target: 'es', context, refresh: true });
		if (refresh.format.type !== 'json_object') throw new Error('Expected a JSON schema');
		const schema = JSON.parse(refresh.format.schema);
		expect(schema.properties.translations.required).toEqual(['1']);
		expect(schema.required).toContain('summary');
	});
});
