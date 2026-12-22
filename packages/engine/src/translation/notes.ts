import { z } from 'zod';

export const MAX_NOTES_LENGTH = 300;

export const HONORIFICS = ['auto', 'keep', 'drop'] as const;
export const TONES = ['auto', 'casual', 'formal'] as const;

/** How the reader wants the local model to translate; `auto` leaves the choice to the model. */
export const TranslationNotes = z.object({
	honorifics: z.enum(HONORIFICS),
	tone: z.enum(TONES),
	text: z.string().max(MAX_NOTES_LENGTH)
});

export type TranslationNotes = z.infer<typeof TranslationNotes>;

export const NO_NOTES: TranslationNotes = { honorifics: 'auto', tone: 'auto', text: '' };

const HONORIFIC_RULES: Record<TranslationNotes['honorifics'], string | undefined> = {
	auto: undefined,
	keep: 'Keep Japanese honorifics such as -san, -kun, -chan and -sensei, joined to the name with a hyphen.',
	drop: 'Drop Japanese honorifics such as -san, -kun and -chan; carry their politeness in the wording instead.'
};

const TONE_RULES: Record<TranslationNotes['tone'], string | undefined> = {
	auto: undefined,
	casual: 'Use a casual, informal tone.',
	formal: 'Use a formal, polite tone.'
};

/** The notes as lines for the model's instructions; empty when every choice is left to the model. */
export function notesLines(notes: TranslationNotes): string[] {
	const text = notes.text.trim();
	return [
		HONORIFIC_RULES[notes.honorifics],
		TONE_RULES[notes.tone],
		text ? `The reader's notes: ${text}` : undefined
	].filter((line) => line !== undefined);
}
