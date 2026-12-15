import { z } from 'zod';
import { Character, notesBlock, type ChapterLine, type ChapterNotes } from './chapter';
import { LANGUAGE_NAMES, type TargetLanguage } from './languages';
import { stripReasoning, TranslationFormatError, type ModelPrompt } from './page-prompt';
import { GlossaryEntry } from './series';

const ChapterOutput = z.object({
	summary: z
		.string()
		.describe('At most three sentences in English: what happens in the chapter so far'),
	characters: z.array(Character).describe('Characters these pages add to the notes'),
	glossary: z
		.array(GlossaryEntry)
		.describe('Recurring terms these pages add to the notes, with their translation')
});

/**
 * Room for the summary and the characters and terms of one batch. The answer leaves out what the
 * notes already hold, so it does not grow with the chapter.
 */
const NOTES_TOKENS = 1024;

/**
 * One request of a chapter's preparation: the notes so far, the texts of the next pages, and a
 * JSON schema for the summary and the characters and terms these pages add.
 */
export function buildChapterPrompt(input: {
	lines: readonly ChapterLine[];
	notes: ChapterNotes;
	target: TargetLanguage;
}): ModelPrompt {
	const language = LANGUAGE_NAMES[input.target];
	const system = [
		`You read a chapter of Japanese manga before it is translated into ${language}, and keep ` +
			'notes that help translate every page the same way.',
		'You receive your notes so far and the texts of the next pages in reading order. Answer with ' +
			'JSON only:',
		'- `summary`: at most three sentences in English about what happens in the chapter so far, ' +
			'these pages included.\n' +
			`- \`characters\`: the people of these pages that your notes do not list yet, each with their name exactly as the texts write it, without honorifics such as さん, its ${language} spelling, ` +
			'and up to ten words in English on who they are, their gender and how they speak.\n' +
			'- `glossary`: recurring words of these pages, other than names, that your notes do not ' +
			'list yet, such as places, groups, titles and invented words, exactly as the texts write ' +
			`them, with their ${language} translation.`,
		'A character or term is a name or a word, never a line of dialogue. Use the names and ' +
			'translations of your notes for everyone and everything they already list.'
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
