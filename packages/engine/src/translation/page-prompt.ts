import { z } from 'zod';
import { LANGUAGE_NAMES, type TargetLanguage } from './languages';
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

function contextBlock(context: SeriesContext): string {
	const parts: string[] = [];
	if (context.summary) parts.push(`Story so far: ${context.summary}`);
	if (context.glossary.length > 0) {
		parts.push(
			`Glossary (always translate these the same way):\n${context.glossary
				.map((entry) => `- ${entry.source} → ${entry.target}`)
				.join('\n')}`
		);
	}
	if (context.recentPages.length > 0) {
		parts.push(
			`Previous pages:\n${context.recentPages
				.map((page) => page.map((line) => `${line.source} → ${line.translation}`).join('\n'))
				.join('\n---\n')}`
		);
	}
	return parts.join('\n\n');
}

function systemPrompt(target: TargetLanguage, context: SeriesContext, task: string): string {
	return [
		`You translate Japanese manga into ${LANGUAGE_NAMES[target]}.`,
		task,
		contextBlock(context)
	]
		.filter(Boolean)
		.join('\n\n');
}

/** Room for the refreshed summary and a full glossary. */
const CONTEXT_TOKENS = 1024;

/**
 * One request per page: the numbered texts in reading order, the series context, and a JSON
 * schema for the answer. `refresh` also asks for a new summary and glossary.
 */
export function buildPagePrompt(input: {
	texts: readonly string[];
	target: TargetLanguage;
	context: SeriesContext;
	refresh: boolean;
}): PagePrompt {
	const system = systemPrompt(
		input.target,
		input.context,
		'You receive the numbered texts of one page in reading order. Translate every text into natural, ' +
			`spoken ${LANGUAGE_NAMES[input.target]} that fits a speech bubble. Keep the tone of each character, sound ` +
			'effects as sound effects, and names consistent with the glossary. Answer with JSON only: ' +
			'`translations` maps the number of every text to its translation.'
	);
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

const BubbleOutput = z.object({ translation: z.string().min(1) });

/**
 * One request for text `index` of a page: every text of the page with its current translation, so
 * the model keeps names and tone consistent with the rest of the page.
 */
export function buildBubblePrompt(input: {
	texts: readonly string[];
	translations: readonly string[];
	index: number;
	target: TargetLanguage;
	context: SeriesContext;
}): PagePrompt {
	const language = LANGUAGE_NAMES[input.target];
	const number = input.index + 1;
	const system = systemPrompt(
		input.target,
		input.context,
		'You receive the numbered texts of one page in reading order, each with its current translation. ' +
			`The reader asked for a new translation of one text. Translate it into natural, spoken ${language} ` +
			'that fits a speech bubble and the rest of the page. Keep the tone of its character and names ' +
			'consistent with the glossary. Answer with JSON only: `translation` is the new translation.'
	);
	const user = [
		input.texts
			.map((text, index) => `${index + 1}. ${text} → ${input.translations[index] || '(none yet)'}`)
			.join('\n'),
		`Translate text ${number} again.`
	].join('\n\n');
	const source = input.texts[input.index] ?? '';
	return {
		system,
		user,
		schema: JSON.stringify(z.toJSONSchema(BubbleOutput)),
		maxTokens: 32 + 4 * source.length
	};
}

/** Parses the model's answer to `buildBubblePrompt` for the text `source`. */
export function parseBubbleAnswer(raw: string, source: string): string {
	let json: unknown;
	try {
		json = JSON.parse(raw.replace(LEADING_REASONING, ''));
	} catch {
		throw new TranslationFormatError('The model did not answer with JSON');
	}
	const parsed = BubbleOutput.safeParse(json);
	if (!parsed.success)
		throw new TranslationFormatError(`Unexpected answer: ${parsed.error.message}`);
	const translation = parsed.data.translation.trim();
	if (!translation) throw new TranslationFormatError('The model left the text out');
	if (translation.length > maxTranslationLength(source))
		throw new TranslationFormatError('The translation ran away');
	return translation;
}
