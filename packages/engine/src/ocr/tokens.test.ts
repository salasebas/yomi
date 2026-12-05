import { describe, expect, test } from 'bun:test';
import { bannedTokens, decodeTokens, END_TOKEN, pickToken } from './tokens';

const vocabulary = [
	'[PAD]',
	'[UNK]',
	'[CLS]',
	'[SEP]',
	'[MASK]',
	'<unused0>',
	'あ',
	'い',
	'…',
	'.',
	'・'
];

describe('decodeTokens', () => {
	test('joins characters and drops special tokens', () => {
		expect(decodeTokens([2, 6, 5, 7, 3], vocabulary)).toBe('あい');
	});

	test('normalizes ellipses the way manga-ocr does', () => {
		expect(decodeTokens([2, 6, 8], vocabulary)).toBe('あ...');
		expect(decodeTokens([2, 10, 10, 10, 6], vocabulary)).toBe('...あ');
	});
});

describe('bannedTokens', () => {
	test('forbids the token that would repeat a trigram', () => {
		expect(bannedTokens([2, 6, 7, 9, 6, 7])).toEqual(new Set([9]));
	});

	test('allows anything while no bigram repeats', () => {
		expect(bannedTokens([2, 6, 7])).toEqual(new Set());
	});
});

describe('pickToken', () => {
	test('takes the highest logit that is not banned', () => {
		expect(pickToken([0, 0, 0, 1, 5, 9], new Set([5]))).toBe(4);
	});

	test('ends the text when every token is banned', () => {
		expect(pickToken([1, 2], new Set([0, 1]))).toBe(END_TOKEN);
	});
});
