import { describe, expect, test } from 'bun:test';
import { parseBubbleAnswer, TranslationFormatError } from './page-prompt';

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
