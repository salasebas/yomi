import { NO_NOTES, TARGET_LANGUAGES, TranslationNotes } from '@yomi/engine';
import type { TranslatorKind } from '@yomi/reader/job';
import { LetteringPreferences } from '@yomi/reader/lettering';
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
	lettering: LetteringPreferences.catch(() => LetteringPreferences.parse({})),
	notes: TranslationNotes.catch(NO_NOTES)
});

export type Preferences = z.infer<typeof Preferences>;

/** Missing fields fall back to the original settings record, then to their defaults. */
export function loadPreferences(): Preferences {
	const stored: Record<string, unknown> = {};
	try {
		Object.assign(stored, JSON.parse(localStorage.getItem(KEY) ?? '{}'));
	} catch (error) {
		console.warn('The playground could not read its in-page settings', error);
	}
	for (const field of Object.keys(Preferences.shape)) {
		try {
			const value = localStorage.getItem(`${KEY}:${field}`);
			if (value !== null) stored[field] = JSON.parse(value);
		} catch (error) {
			console.warn('The playground could not read an in-page preference', error);
		}
	}
	return Preferences.parse(stored);
}

export function savePreferences(patch: Partial<Preferences>): void {
	try {
		for (const [field, value] of Object.entries(patch)) {
			localStorage.setItem(`${KEY}:${field}`, JSON.stringify(value));
		}
	} catch (error) {
		console.warn('The playground could not save its in-page settings', error);
	}
}

export function watchPreferences(onChange: (preferences: Preferences) => void): () => void {
	function update(event: StorageEvent): void {
		if (event.storageArea !== localStorage) return;
		if (event.key === null || event.key === KEY || event.key.startsWith(`${KEY}:`)) {
			onChange(loadPreferences());
		}
	}

	window.addEventListener('storage', update);
	return () => window.removeEventListener('storage', update);
}
