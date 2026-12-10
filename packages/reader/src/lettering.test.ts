import { describe, expect, test } from 'bun:test';
import { LetteringPreferences, letteringStyle } from './lettering';

describe('letteringStyle', () => {
	test('turns the smallest size on screen into image pixels of a page shown smaller', () => {
		const preferences = LetteringPreferences.parse({ minFontSize: 12 });
		expect(letteringStyle(preferences, 'en', 0.5).minFontSize).toBe(24);
	});

	test('letters each target language in the font chosen for it', () => {
		const preferences = LetteringPreferences.parse({ fonts: { en: 'bangers' } });
		expect(letteringStyle(preferences, 'en', 1).fontFamily).toStartWith("'Yomi Bangers'");
		expect(letteringStyle(preferences, 'es', 1).fontFamily).toStartWith("'Yomi Comic Neue'");
	});
});
