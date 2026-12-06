import { z } from 'zod';
import type { GlossaryTerm } from './glossary';
import { LANGUAGE_NAMES, type TargetLanguage } from './languages';
import { notesLines, type TranslationNotes } from './notes';
import { GlossaryEntry, type SeriesContext } from './series';

/**
 * The answer for `count` texts. `translations` has one required key per text number, so a model
 * held to this schema by constrained decoding cannot leave a text out.
 */
function pageOutput(count: number, refresh: boolean) {
	const translations = z.object(
		Object.fromEntries(
			Array.from({ length: count }, (_, index) => [String(index + 1), z.string().min(1)])
		)
	);
	const context = {
		summary: z
			.string()
			.describe('Two sentences in English: who is in the story so far and what is happening'),
		glossary: z.array(GlossaryEntry).describe('Character names and recurring terms seen so far')
	};
	return z.object(refresh ? { translations, ...context } : { translations });
}

export interface PagePrompt {
	readonly system: string;
	readonly user: string;
	/** JSON schema of the expected answer. */
	readonly schema: string;
	/**
	 * A ceiling on the answer's length, about three times the longest answer measured, so a model
	 * stuck repeating one character stops instead of generating until its context is full.
	 */
	readonly maxTokens: number;
}

export interface PageAnswer {
	readonly translations: readonly string[];
	readonly refresh?: { summary: string; glossary: GlossaryEntry[] };
}

export class TranslationFormatError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'TranslationFormatError';
	}
}

function notesBlock(notes: TranslationNotes): string {
	const lines = notesLines(notes);
	return lines.length > 0
		? `How the reader wants it translated:\n${lines.map((line) => `- ${line}`).join('\n')}`
		: '';
}

function termsBlock(terms: readonly GlossaryTerm[]): string {
	if (terms.length === 0) return '';
	return `The reader's glossary. Always translate these terms this way:\n${terms
		.map((term) => `- ${term.source} → ${term.target}${term.note ? ` (${term.note})` : ''}`)
		.join('\n')}`;
}

/**
 * The series context, leaving out the glossary entries and the lines of previous pages that the
 * reader's terms replace: those whose source contains a term or is part of one, such as
 * `相川さん` for the term `相川`.
 */
function contextBlock(context: SeriesContext, terms: readonly GlossaryTerm[]): string {
	const replaced = (source: string) =>
		terms.some((term) => source.includes(term.source) || term.source.includes(source));
	const parts: string[] = [];
	if (context.summary) parts.push(`Story so far: ${context.summary}`);
	const glossary = context.glossary.filter((entry) => !replaced(entry.source));
	if (glossary.length > 0) {
		parts.push(
			`Glossary (always translate these the same way):\n${glossary
				.map((entry) => `- ${entry.source} → ${entry.target}`)
				.join('\n')}`
		);
	}
	const recentPages = context.recentPages
		.map((page) => page.filter((line) => !replaced(line.source)))
		.filter((page) => page.length > 0);
	if (recentPages.length > 0) {
		parts.push(
			`Previous pages:\n${recentPages
				.map((page) => page.map((line) => `${line.source} → ${line.translation}`).join('\n'))
				.join('\n---\n')}`
		);
	}
	return parts.join('\n\n');
}

/** Room for the refreshed summary and a full glossary. */
const CONTEXT_TOKENS = 1024;

/**
 * One request per page: the numbered texts in reading order, the series context, and a JSON
 * schema for the answer. `refresh` also asks for a new summary and glossary.
 *
 * The system prompt opens with what changes least: the instructions, the reader's notes, then
 * the reader's terms that appear on the page, sorted. It stays the same up to the series context
 * while those terms and notes do not change.
 */
export function buildPagePrompt(input: {
	texts: readonly string[];
	target: TargetLanguage;
	context: SeriesContext;
	refresh: boolean;
	terms: readonly GlossaryTerm[];
	notes: TranslationNotes;
}): PagePrompt {
	const language = LANGUAGE_NAMES[input.target];
	const system = [
		`You translate Japanese manga into ${language}.`,
		'You receive the numbered texts of one page in reading order. Translate every text into natural, ' +
			`spoken ${language} that fits a speech bubble. Keep the tone of each character, sound ` +
			'effects as sound effects, and names consistent with the glossary. Answer with JSON only: ' +
			'`translations` maps the number of every text to its translation.',
		notesBlock(input.notes),
		termsBlock(input.terms),
		contextBlock(input.context, input.terms)
	]
		.filter(Boolean)
		.join('\n\n');
	const user = [
		input.texts.map((text, index) => `${index + 1}. ${text}`).join('\n'),
		input.refresh
			? 'Also write `summary`, two sentences in English about the story so far, and `glossary`, the character names and recurring terms with their translations.'
			: ''
	]
		.filter(Boolean)
		.join('\n\n');
	const schema = z.toJSONSchema(pageOutput(input.texts.length, input.refresh));
	const sourceLength = input.texts.reduce((total, text) => total + text.length, 0);
	const maxTokens =
		64 + 16 * input.texts.length + 4 * sourceLength + (input.refresh ? CONTEXT_TOKENS : 0);
	return { system, user, schema: JSON.stringify(schema), maxTokens };
}

/** Qwen3 opens its answer with an empty `<think></think>` block even when thinking is off. */
const LEADING_REASONING = /^\s*<think>[\s\S]*?<\/think>/;

/**
 * Spanish and English run up to about four characters per Japanese one; a translation far past
 * that is a model repeating itself, not a translation.
 */
function maxTranslationLength(source: string): number {
	return 40 + 10 * source.length;
}

/** Parses the model's answer to `texts`; every text must come back exactly once. */
export function parsePageAnswer(
	raw: string,
	texts: readonly string[],
	refresh: boolean
): PageAnswer {
	const count = texts.length;
	let json: unknown;
	try {
		json = JSON.parse(raw.replace(LEADING_REASONING, ''));
	} catch {
		throw new TranslationFormatError('The model did not answer with JSON');
	}
	const parsed = pageOutput(count, refresh).safeParse(json);
	if (!parsed.success) {
		throw new TranslationFormatError(`Unexpected answer: ${parsed.error.message}`);
	}
	const data: {
		translations: Record<string, string>;
		summary?: string;
		glossary?: GlossaryEntry[];
	} = parsed.data;
	const translations = Array.from({ length: count }, (_, index) =>
		data.translations[String(index + 1)]?.trim()
	);
	const missing = translations.flatMap((text, index) => (text ? [] : [index + 1]));
	if (missing.length > 0) {
		throw new TranslationFormatError(`The model left out text ${missing.join(', ')}`);
	}
	const runaway = translations.flatMap((text, index) =>
		(text?.length ?? 0) > maxTranslationLength(texts[index] ?? '') ? [index + 1] : []
	);
	if (runaway.length > 0) {
		throw new TranslationFormatError(`The translation of text ${runaway.join(', ')} ran away`);
	}
	return {
		translations: translations.filter((text) => text !== undefined),
		refresh:
			data.summary !== undefined && data.glossary
				? { summary: data.summary, glossary: data.glossary }
				: undefined
	};
}
