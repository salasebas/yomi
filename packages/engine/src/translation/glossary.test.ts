import { describe, expect, test } from 'bun:test';
import {
	GlossaryFileError,
	GlossaryTerm,
	parseGlossaryFile,
	serializeGlossary,
	termsForPage,
	translateWithTerms
} from './glossary';

function term(source: string, target: string, site = ''): GlossaryTerm {
	return GlossaryTerm.parse({ source, target, site });
}

describe('termsForPage', () => {
	test('keeps the terms on the page for this site, the site term first, sorted by source', () => {
		const terms = [
			term('レーネ', 'Lene'),
			term('レーネ', 'Rene', 'reader.example'),
			term('メル', 'Mel', 'other.example'),
			term('相川', 'Aikawa'),
			term('枢', 'Kururu')
		];
		const texts = ['相川さん', 'レーネさん?', 'メルが来た'];
		expect(termsForPage({ terms, texts, site: 'reader.example' })).toEqual([
			term('レーネ', 'Rene', 'reader.example'),
			term('相川', 'Aikawa')
		]);
	});
});

describe('translateWithTerms', () => {
	function translator(dropPlaceholderWhenContaining: readonly string[] = []) {
		const calls: string[][] = [];
		const translate = async (texts: readonly string[]) => {
			calls.push([...texts]);
			return texts.map((text) =>
				dropPlaceholderWhenContaining.some((part) => text.includes(part))
					? text.replace('{1}', '')
					: `> ${text}`
			);
		};
		return { calls, translate };
	}

	test('of terms starting at the same place the longest wins, and each translation comes back', async () => {
		const { calls, translate } = translator();
		const result = await translateWithTerms({
			texts: ['桜野ツバメとツバメ', '相川さん'],
			terms: [
				term('ツバメ', 'Swallow'),
				term('桜野ツバメ', 'Tsubame Sakurano'),
				term('相川', 'Aikawa')
			],
			translate
		});
		expect(calls).toEqual([['{1}と{2}', '{1}さん']]);
		expect(result).toEqual(['> Tsubame SakuranoとSwallow', '> Aikawaさん']);
	});

	test('a placeholder is never matched as a term, and a target is inserted literally', async () => {
		const { calls, translate } = translator();
		const result = await translateWithTerms({
			texts: ['相川は1年生'],
			terms: [term('相川', 'A$&B'), term('1', 'one')],
			translate
		});
		expect(calls).toEqual([['{1}は{2}年生']]);
		expect(result).toEqual(['> A$&Bはone年生']);
	});

	test('keeps literal placeholder text separate from glossary references', async () => {
		const { translate } = translator();
		expect(
			await translateWithTerms({
				texts: ['{1} 相川 {02} 相川'],
				terms: [term('相川', 'Haruka')],
				translate
			})
		).toEqual(['> {1} Haruka {02} Haruka']);
	});

	test('translates a text again without placeholders when the translator drops one', async () => {
		const { calls, translate } = translator(['いいの']);
		const result = await translateWithTerms({
			texts: ['相川さん', '相川いいの'],
			terms: [term('相川', 'Aikawa')],
			translate
		});
		expect(calls).toEqual([['{1}さん', '{1}いいの'], ['相川いいの']]);
		expect(result).toEqual(['> Aikawaさん', '相川いいの']);
	});
});

describe('glossary files', () => {
	test('an exported glossary imports as the same terms', () => {
		const terms = [term('相川', 'Aikawa', 'reader.example'), term('枢', 'Kururu')];
		expect(parseGlossaryFile(serializeGlossary(terms))).toEqual(terms);
	});

	test('a term without a note or site applies on every site', () => {
		const file = JSON.stringify({
			format: 'yomi-glossary',
			version: 1,
			terms: [{ source: ' 相川 ', target: 'Aikawa' }]
		});
		expect(parseGlossaryFile(file)).toEqual([term('相川', 'Aikawa')]);
	});

	test('rejects a file that is not a Yomi glossary', () => {
		expect(() => parseGlossaryFile('{"terms": []}')).toThrow(GlossaryFileError);
		expect(() => parseGlossaryFile('not json')).toThrow(GlossaryFileError);
	});
});
