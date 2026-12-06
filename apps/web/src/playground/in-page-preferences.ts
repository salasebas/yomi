import { DEFAULT_SOURCE_LANGUAGE, SOURCE_LANGUAGES, TARGET_LANGUAGES } from '@yomi/engine';
import { TRANSLATORS } from '@yomi/reader/job';
import { z } from 'zod';

const KEY = 'yomi-playground:in-page-settings';

const Preferences = z.object({
	sourceLanguage: z.enum(SOURCE_LANGUAGES).catch(DEFAULT_SOURCE_LANGUAGE),
	targetLanguage: z
		.enum(TARGET_LANGUAGES)
		.catch(() => (navigator.language.startsWith('es') ? 'es' : 'en')),
	translator: z.enum(TRANSLATORS).catch(() => ('Translator' in globalThis ? 'chrome' : 'local')),
	autoTranslate: z.boolean().catch(false)
});

export type Preferences = z.infer<typeof Preferences>;

/** The in-page reader's settings from this browser's storage; missing or invalid fields take their defaults. */
export function loadPreferences(): Preferences {
	let stored: unknown = {};
	try {
		stored = JSON.parse(localStorage.getItem(KEY) ?? '{}');
	} catch (error) {
		console.warn('The playground could not read its in-page settings', error);
	}
	const parsed = Preferences.safeParse(stored);
	return parsed.success ? parsed.data : Preferences.parse({});
}

export function savePreferences(preferences: Preferences): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(preferences));
	} catch (error) {
		console.warn('The playground could not save its in-page settings', error);
	}
}
