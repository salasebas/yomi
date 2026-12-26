import { expect, test } from 'bun:test';
import { translationLabel } from './labels';

test('a saved fallback keeps both original timings after switching translators', () => {
	expect(
		translationLabel({
			selected: 'local',
			fromCache: true,
			provenance: {
				actual: 'chrome',
				elapsedMs: 150,
				fallback: { reason: 'rejected', elapsedMs: 780 }
			}
		})
	).toBe(
		"Saved · Chrome's translator (150 ms) · Yomi rejected Gemini Nano’s answer (780 ms) · Selected: Local model"
	);
});

test('legacy pages cannot be attributed to the current translator', () => {
	expect(translationLabel({ selected: 'nano', fromCache: true, provenance: null })).toBe(
		'Saved translation · Unknown translator · Selected: Gemini Nano'
	);
});

test('Gemini API and Gemini Nano have distinct labels', () => {
	expect(
		translationLabel({
			selected: 'api',
			fromCache: false,
			provenance: { actual: 'api', provider: 'gemini', elapsedMs: 25 }
		})
	).toBe('Fresh · Gemini API (25 ms)');
});
