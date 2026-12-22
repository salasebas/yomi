import { NO_NOTES, TARGET_LANGUAGES, TranslationNotes } from '@yomi/engine';
import type { TranslatorKind } from '@yomi/reader/job';
import { z } from 'zod';

const KEY = 'yomi-playground:in-page-settings';

/** The API translator keeps the user's key in the extension only. */
export const PLAYGROUND_TRANSLATORS = [
	'chrome',
	'local'
] as const satisfies readonly TranslatorKind[];

const Preferences = z.object({
	targetLanguage: z
		.enum(TARGET_LANGUAGES)
		.catch(() => (navigator.language.startsWith('es') ? 'es' : 'en')),
	translator: z
		.enum(PLAYGROUND_TRANSLATORS)
		.catch(() => ('Translator' in globalThis ? 'chrome' : 'local')),
	autoTranslate: z.boolean().catch(false),
	hoverButtons: z.boolean().catch(true),
	bubblesOnly: z.boolean().catch(false),
	notes: TranslationNotes.catch(NO_NOTES)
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
