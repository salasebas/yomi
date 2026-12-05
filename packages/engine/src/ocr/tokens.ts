/** Token ids of the manga-ocr vocabulary (`cl-tohoku/bert-base-japanese-char-v2`). */
export const START_TOKEN = 2;
export const END_TOKEN = 3;
const FIRST_TEXT_TOKEN = 5;
export const MAX_TOKENS = 300;
const NO_REPEAT_NGRAM = 3;

export function parseVocabulary(text: string): string[] {
	return text.split('\n').slice(0, -1);
}

/** Joins character tokens, dropping special ones, and normalizes the way manga-ocr does. */
export function decodeTokens(ids: readonly number[], vocabulary: readonly string[]): string {
	const text = ids
		.filter((id) => id >= FIRST_TEXT_TOKEN)
		.map((id) => vocabulary[id] ?? '')
		.filter((token) => !token.startsWith('<unused'))
		.join('');
	return text
		.replace(/\s+/g, '')
		.replace(/…/g, '...')
		.replace(/[・.]{2,}/g, (dots) => '.'.repeat(dots.length));
}

/**
 * Tokens that would repeat an n-gram already in `sequence`, which the model's generation config
 * forbids (`no_repeat_ngram_size`).
 */
export function bannedTokens(sequence: readonly number[]): Set<number> {
	const banned = new Set<number>();
	const prefixLength = NO_REPEAT_NGRAM - 1;
	if (sequence.length < prefixLength) return banned;
	const prefix = sequence.slice(-prefixLength);
	for (let start = 0; start + prefixLength < sequence.length; start++) {
		if (prefix.every((token, offset) => sequence[start + offset] === token)) {
			const next = sequence[start + prefixLength];
			if (next !== undefined) banned.add(next);
		}
	}
	return banned;
}

/** Greedy choice over one row of logits, skipping banned tokens. */
export function pickToken(logits: ArrayLike<number>, banned: ReadonlySet<number>): number {
	let best = END_TOKEN;
	let bestScore = -Infinity;
	for (let id = 0; id < logits.length; id++) {
		const score = logits[id] ?? -Infinity;
		if (score > bestScore && !banned.has(id)) {
			best = id;
			bestScore = score;
		}
	}
	return best;
}
