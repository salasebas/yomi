import { describe, expect, test } from 'bun:test';
import { NO_NOTES } from './notes';
import { buildBubblePrompt, parseBubbleAnswer, TranslationFormatError } from './page-prompt';
import { emptyContext } from './series';

describe('parseBubbleAnswer', () => {
	test("reads the translation after Qwen3's empty think block", () => {
		expect(parseBubbleAnswer('<think>\n\n</think>{"translation": " ¡Vamos! "}', '行くぞ')).toBe(
			'¡Vamos!'
		);
	});

	test('rejects a translation that runs far past its source', () => {
		const source = 'あ';
		const runaway = JSON.stringify({ translation: '¡'.repeat(51) });
		expect(() => parseBubbleAnswer(runaway, source)).toThrow(TranslationFormatError);
		const longest = JSON.stringify({ translation: 'a'.repeat(50) });
		expect(parseBubbleAnswer(longest, source)).toBe('a'.repeat(50));
	});
});

test('the bubble prompt shows the other translations but not the one to replace, which the model would copy', () => {
	const { user } = buildBubblePrompt({
		texts: ['なに', '猫だ'],
		translations: ['What', 'A dog'],
		index: 1,
		target: 'en',
		context: emptyContext({ series: 'r.example/s', chapter: 'r.example/s/1' }),
		terms: [],
		notes: NO_NOTES
	});
	expect(user).toContain('1. なに → What\n2. 猫だ\n');
	expect(user).toContain('Translate text 2.');
	expect(user).not.toContain('A dog');
});
