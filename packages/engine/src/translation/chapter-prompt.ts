import { z } from 'zod';
import { Character, notesBlock, type ChapterLine, type ChapterNotes } from './chapter';
import { LANGUAGE_NAMES, type TargetLanguage } from './languages';
import { stripReasoning, TranslationFormatError, type PagePrompt } from './page-prompt';
import { GlossaryEntry } from './series';

const ChapterOutput = z.object({
	summary: z
		.string()
		.describe('At most three sentences in English: what happens in the chapter so far'),
	characters: z.array(Character).describe('Every named character so far'),
	glossary: z
		.array(GlossaryEntry)
		.describe('Recurring terms other than character names, with their translation')
});

/** Room for a summary, twelve characters and twenty terms. */
const NOTES_TOKENS = 1024;

/**
 * One request of a chapter's preparation: the notes so far, the texts of the next pages, and a
 * JSON schema for the updated notes.
 */
export function buildChapterPrompt(input: {
	lines: readonly ChapterLine[];
	notes: ChapterNotes;
	target: TargetLanguage;
}): PagePrompt {
	const language = LANGUAGE_NAMES[input.target];
	const system = [
		`You read a chapter of Japanese manga before it is translated into ${language}, and keep ` +
			'notes that help translate every page the same way.',
		'You receive your notes so far and the texts of the next pages in reading order. Answer with ' +
			'JSON only: the notes, updated with these pages.',
		'- `summary`: at most three sentences in English about what happens in the chapter so far.\n' +
			`- \`characters\`: the people of the story, each with their name exactly as the texts write it, without honorifics such as さん, its ${language} spelling, ` +
			'and up to ten words in English on who they are, their gender and how they speak.\n' +
			'- `glossary`: recurring words other than names, such as places, groups, titles ' +
			`and invented words, exactly as the texts write them, with their ${language} translation.`,
		'A character or term is a name or a word, never a line of dialogue.',
		'Keep every name and term of your notes, translated the same way.'
	].join('\n\n');
	const pages: string[] = [];
	let page: number | undefined;
	for (const line of input.lines) {
		if (line.page !== page) {
			page = line.page;
			pages.push(`Page ${page}:`);
		}
		pages.push(`- ${line.text}`);
	}
	const notes = notesBlock(input.notes);
	const user = [notes ? `Notes so far:\n${notes}` : 'No notes yet.', pages.join('\n')].join('\n\n');
	return {
		system,
		user,
		schema: JSON.stringify(z.toJSONSchema(ChapterOutput)),
		maxTokens: NOTES_TOKENS
	};
}

export function parseChapterAnswer(raw: string): ChapterNotes {
	let json: unknown;
	try {
		json = JSON.parse(stripReasoning(raw));
	} catch {
		throw new TranslationFormatError('The model did not answer with JSON');
	}
	const parsed = ChapterOutput.safeParse(json);
	if (!parsed.success) {
		throw new TranslationFormatError(`Unexpected answer: ${parsed.error.message}`);
	}
	return parsed.data;
}
