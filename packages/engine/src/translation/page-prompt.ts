import { z } from 'zod';
import { LANGUAGE_NAMES, type TargetLanguage } from './languages';
import { GlossaryEntry, type SeriesContext } from './series';

/**
 * The answer for `count` texts with the refreshed series context. `translations` has one required
 * key per text number, so a model held to this schema by constrained decoding cannot leave a text
 * out.
 */
function refreshOutput(count: number) {
	return z.object({
		translations: z.object(
			Object.fromEntries(
				Array.from({ length: count }, (_, index) => [String(index + 1), z.string().min(1)])
			)
		),
		summary: z
			.string()
			.describe('Two sentences in English: who is in the story so far and what is happening'),
		glossary: z.array(GlossaryEntry).describe('Character names and recurring terms seen so far')
	});
}

/**
 * The answer for `count` texts without the series context: `1. …` to `count. …`, one per line,
 * so constrained decoding cannot leave a text out. It takes about 20% fewer tokens than the same
 * translations as JSON.
 */
function linesGrammar(count: number): string {
	const lines = Array.from({ length: count }, (_, index) => `"${index + 1}. " line`);
	return `root ::= ${lines.join(' "\\n" ')}\nline ::= [^\\n]+`;
}

/** How the model must answer, in the shape of WebLLM's `response_format`. */
export type AnswerFormat =
	| { readonly type: 'json_object'; readonly schema: string }
	| { readonly type: 'grammar'; readonly grammar: string };

export interface PagePrompt {
	readonly system: string;
	readonly user: string;
	readonly format: AnswerFormat;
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

/** Room for the refreshed summary and a full glossary. */
const CONTEXT_TOKENS = 1024;

/**
 * One request per page: the numbered texts in reading order, the series context, and the format
 * of the answer. `refresh` also asks for a new summary and glossary, in JSON.
 */
export function buildPagePrompt(input: {
	texts: readonly string[];
	target: TargetLanguage;
	context: SeriesContext;
	refresh: boolean;
}): PagePrompt {
	const language = LANGUAGE_NAMES[input.target];
	const system = [
		`You translate Japanese manga into ${language}.`,
		'You receive the numbered texts of one page in reading order. Translate every text into natural, ' +
			`spoken ${language} that fits a speech bubble. Keep the tone of each character, sound ` +
			'effects as sound effects, and names consistent with the glossary. ' +
			(input.refresh
				? 'Answer with JSON only: `translations` maps the number of every text to its translation.'
				: 'Answer with one line per text, in order: its number, a period, a space and its translation.'),
		contextBlock(input.context)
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
	const format: AnswerFormat = input.refresh
		? {
				type: 'json_object',
				schema: JSON.stringify(z.toJSONSchema(refreshOutput(input.texts.length)))
			}
		: { type: 'grammar', grammar: linesGrammar(input.texts.length) };
	const sourceLength = input.texts.reduce((total, text) => total + text.length, 0);
	const maxTokens =
		64 + 16 * input.texts.length + 4 * sourceLength + (input.refresh ? CONTEXT_TOKENS : 0);
	return { system, user, format, maxTokens };
}

/** Qwen3 opens its answer with an empty `<think></think>` block even when thinking is off. */
const LEADING_REASONING = /^\s*<think>[\s\S]*?<\/think>\s*/;

/**
 * Spanish and English run up to about four characters per Japanese one; a translation far past
 * that is a model repeating itself, not a translation.
 */
function maxTranslationLength(source: string): number {
	return 40 + 10 * source.length;
}

function parseRefresh(raw: string, count: number) {
	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch {
		throw new TranslationFormatError('The model did not answer with JSON');
	}
	const parsed = refreshOutput(count).safeParse(json);
	if (!parsed.success) {
		throw new TranslationFormatError(`Unexpected answer: ${parsed.error.message}`);
	}
	const { translations, summary, glossary }: z.infer<ReturnType<typeof refreshOutput>> =
		parsed.data;
	return {
		translations: Array.from({ length: count }, (_, index) => translations[String(index + 1)]),
		refresh: { summary, glossary }
	};
}

function parseLines(raw: string, count: number): (string | undefined)[] {
	const lines = raw.split('\n');
	if (lines.length !== count) {
		throw new TranslationFormatError(`Expected ${count} lines, got ${lines.length}`);
	}
	return lines.map((line, index) => {
		const prefix = `${index + 1}. `;
		return line.startsWith(prefix) ? line.slice(prefix.length) : undefined;
	});
}

/** Parses the model's answer to `texts`; every text must come back exactly once. */
export function parsePageAnswer(
	raw: string,
	texts: readonly string[],
	refresh: boolean
): PageAnswer {
	const answer = raw.replace(LEADING_REASONING, '');
	const parsed = refresh
		? parseRefresh(answer, texts.length)
		: { translations: parseLines(answer, texts.length), refresh: undefined };
	const translations = parsed.translations.map((text) => text?.trim());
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
		refresh: parsed.refresh
	};
}
