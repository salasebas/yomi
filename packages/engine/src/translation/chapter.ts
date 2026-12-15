import { z } from 'zod';
import type { TargetLanguage } from './languages';
import { GlossaryEntry } from './series';

export const Character = z.object({
	source: z.string().describe('Name as written in Japanese'),
	target: z.string().describe('The name in the target language, used every time it appears'),
	note: z
		.string()
		.describe('Up to ten words in English: who they are, their gender and how they speak')
});

export type Character = z.infer<typeof Character>;

/** What the local model noted while reading a chapter's pages before translating them. */
export interface ChapterNotes {
	readonly summary: string;
	readonly characters: readonly Character[];
	readonly glossary: readonly GlossaryEntry[];
}

/**
 * The notes of one chapter for one target language, kept apart from the series context so that
 * reading later chapters never changes them.
 */
export interface ChapterContext extends ChapterNotes {
	/** The reader URL, including the query that can select a chapter. */
	readonly chapter: string;
	readonly target: TargetLanguage;
	/** The pages Yomi found in the chapter. */
	readonly pageCount: number;
	/** The pages among them that Yomi could read; the notes cover only these. */
	readonly pagesRead: number;
	readonly preparedAt: number;
}

/** A text of the chapter and the page it is on, counted from 1 in reading order. */
export interface ChapterLine {
	readonly page: number;
	readonly text: string;
}

export const EMPTY_NOTES: ChapterNotes = { summary: '', characters: [], glossary: [] };

/**
 * The texts one request reads. With the notes, the instructions and room for the answer, a batch
 * of this many characters stays inside the local model's 4,096-token context window.
 */
const BATCH_CHARACTERS = 800;
const MAX_CHARACTERS = 12;
const MAX_GLOSSARY = 20;
/** A name or term; Qwen3 4B sometimes lists a whole line of dialogue as a character. */
const MAX_SOURCE_LENGTH = 12;

/**
 * Splits the texts of a chapter's pages, in reading order, into batches of at most
 * `BATCH_CHARACTERS` characters. A page whose texts do not fit continues in the next batch; a
 * single text longer than a batch is cut to fit.
 */
export function chapterBatches(pages: readonly (readonly string[])[]): ChapterLine[][] {
	const batches: ChapterLine[][] = [];
	let batch: ChapterLine[] = [];
	let length = 0;
	for (const [index, texts] of pages.entries()) {
		for (const text of texts) {
			const line = { page: index + 1, text: text.slice(0, BATCH_CHARACTERS) };
			if (length + line.text.length > BATCH_CHARACTERS && batch.length > 0) {
				batches.push(batch);
				batch = [];
				length = 0;
			}
			batch.push(line);
			length += line.text.length;
		}
	}
	if (batch.length > 0) batches.push(batch);
	return batches;
}

function mergeBySource<Entry extends { source: string; target: string }>(input: {
	current: readonly Entry[];
	updates: readonly Entry[];
	text: string;
	limit: number;
}): Entry[] {
	const bySource = new Map(input.current.map((entry) => [entry.source, entry]));
	for (const entry of input.updates) {
		const source = entry.source.trim();
		const target = entry.target.trim();
		const isTerm = source.length <= MAX_SOURCE_LENGTH && input.text.includes(source);
		if (source && target && isTerm) bySource.set(source, { ...entry, source, target });
	}
	return [...bySource.values()].slice(0, input.limit);
}

/**
 * The notes after one more batch of `lines`. The model rewrites the summary and lists the
 * characters and terms the batch adds; the earlier ones stay, and a term that names a character
 * moves to the characters. A name or term must be short and appear in the batch, which drops the lines of
 * dialogue and the made-up words the model sometimes lists.
 */
export function mergeNotes(
	current: ChapterNotes,
	update: ChapterNotes,
	lines: readonly ChapterLine[]
): ChapterNotes {
	const text = lines.map((line) => line.text).join('\n');
	const characters = mergeBySource({
		current: current.characters,
		updates: update.characters,
		text,
		limit: MAX_CHARACTERS
	});
	const names = new Set(characters.map((character) => character.source));
	return {
		summary: update.summary.trim() || current.summary,
		characters,
		glossary: mergeBySource({
			current: current.glossary,
			updates: update.glossary,
			text,
			limit: MAX_GLOSSARY
		}).filter((entry) => !names.has(entry.source))
	};
}

/** The notes as the prompts show them, or an empty string when there are none. */
export function notesBlock(notes: ChapterNotes): string {
	const parts: string[] = [];
	if (notes.summary) parts.push(`Summary: ${notes.summary}`);
	if (notes.characters.length > 0) {
		parts.push(
			`Characters:\n${notes.characters
				.map(
					(character) =>
						`- ${character.source} → ${character.target}${character.note ? `: ${character.note}` : ''}`
				)
				.join('\n')}`
		);
	}
	if (notes.glossary.length > 0) {
		parts.push(
			`Glossary:\n${notes.glossary.map((entry) => `- ${entry.source} → ${entry.target}`).join('\n')}`
		);
	}
	return parts.join('\n');
}
