import { JSONParser } from '@streamparser/json';
import { z } from 'zod';
import { notesBlock, type ChapterNotes } from './chapter';
import { LANGUAGE_NAMES, type TargetLanguage } from './languages';
import { GlossaryEntry, needsRefresh, type SeriesContext } from './series';

/**
 * The answer for `count` texts. `translations` has one required key per text number, so a model
 * held to this schema by constrained decoding cannot leave a text out. `nonEmpty` also forbids an
 * empty translation.
 */
function pageOutput(count: number, refresh: boolean, nonEmpty = true) {
	const translation = nonEmpty ? z.string().min(1) : z.string();
	const translations = z.object(
		Object.fromEntries(
			Array.from({ length: count }, (_, index) => [String(index + 1), translation])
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

export interface ModelPrompt {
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

export interface PagePrompt extends ModelPrompt {
	/**
	 * The answer's shape without `minLength`, which OpenAI's strict structured outputs reject.
	 * `parsePageAnswer` rejects an empty translation either way.
	 */
	readonly apiOutput: z.ZodType;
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

/**
 * The context of the page: the chapter's notes when the reader prepared the chapter, otherwise
 * the series summary and glossary, and the last pages either way.
 */
function contextBlock(context: SeriesContext, chapter: ChapterNotes | undefined): string {
	const parts: string[] = [];
	if (chapter) {
		parts.push(
			`This chapter, from notes taken before translating it. Use these names, genders and terms on every page:\n${notesBlock(chapter)}`
		);
	} else {
		if (context.summary) parts.push(`Story so far: ${context.summary}`);
		if (context.glossary.length > 0) {
			parts.push(
				`Glossary (always translate these the same way):\n${context.glossary
					.map((entry) => `- ${entry.source} → ${entry.target}`)
					.join('\n')}`
			);
		}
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
 * One request per page: the numbered texts in reading order, the series context or the chapter's
 * notes, and a JSON schema for the answer. `refresh` also asks for a new summary and glossary.
 */
export function buildPagePrompt(input: {
	texts: readonly string[];
	target: TargetLanguage;
	context: SeriesContext;
	chapter: ChapterNotes | undefined;
	refresh: boolean;
}): PagePrompt {
	const language = LANGUAGE_NAMES[input.target];
	const system = [
		`You translate Japanese manga into ${language}.`,
		'You receive the numbered texts of one page in reading order. Translate every text into natural, ' +
			`spoken ${language} that fits a speech bubble. Keep the tone of each character, sound ` +
			'effects as sound effects, and names consistent with the glossary. Answer with JSON only: ' +
			'`translations` maps the number of every text to its translation.',
		contextBlock(input.context, input.chapter)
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
	return {
		system,
		user,
		schema: JSON.stringify(schema),
		apiOutput: pageOutput(input.texts.length, input.refresh, false),
		maxTokens
	};
}

/** Qwen3 opens its answer with an empty `<think></think>` block even when thinking is off. */
const LEADING_REASONING = /^\s*<think>[\s\S]*?<\/think>/;

export function stripReasoning(answer: string): string {
	return answer.replace(LEADING_REASONING, '');
}

/**
 * Spanish and English run up to about four characters per Japanese one; a translation far past
 * that is a model repeating itself, not a translation.
 */
function isRunaway(translation: string, source: string): boolean {
	return translation.length > 40 + 10 * source.length;
}

/** Gets the translation of the text at `index`, in reading order. */
export type TranslationListener = (index: number, translation: string) => void;

/**
 * Reads the model's answer as it streams and reports each translation as soon as its string
 * closes, so the reader can draw a page's first texts while the model writes the rest. It skips
 * a translation that `parsePageAnswer` would reject, and stops at the first text that is not
 * JSON; `parsePageAnswer` still checks the whole answer once it ends.
 */
export class PageAnswerStream {
	private readonly parser = new JSONParser({ paths: ['$.translations.*'], keepStack: false });
	/** The answer before its JSON starts, which holds Qwen3's empty `<think></think>` block. */
	private head = '';
	private inJson = false;

	constructor(texts: readonly string[], onTranslation: TranslationListener) {
		this.parser.onValue = ({ key, value }) => {
			const index = Number(key) - 1;
			const source = texts[index];
			if (typeof value !== 'string' || source === undefined) return;
			const translation = value.trim();
			if (translation && !isRunaway(translation, source)) onTranslation(index, translation);
		};
		// JSONParser throws from `write` unless `onError` is set. After an error or the end of the
		// JSON, it reports no more values.
		this.parser.onError = () => {};
	}

	write(delta: string): void {
		let json = delta;
		if (!this.inJson) {
			this.head += delta;
			json = stripReasoning(this.head).trimStart();
			if (!json.startsWith('{')) return;
			this.inJson = true;
		}
		this.parser.write(json);
	}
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
		json = JSON.parse(stripReasoning(raw));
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
		isRunaway(text ?? '', texts[index] ?? '') ? [index + 1] : []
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

/** The texts of one page to translate, with what the translator knows about the series. */
export interface PageRequest {
	readonly texts: readonly string[];
	readonly target: TargetLanguage;
	readonly context: SeriesContext;
	readonly chapter?: ChapterNotes | undefined;
	/**
	 * Gets each translation as soon as the model has written it; when the answer fails its check,
	 * the retry reports every text again.
	 */
	readonly onTranslation: TranslationListener;
}

/** A translator that answers a whole page in one request. */
export interface PageTranslator {
	translatePage(request: PageRequest): Promise<PageAnswer>;
}

/**
 * Asks for the answer to a page, and asks once more when the answer fails its check. `ask` sends
 * the prompt, writes each piece of the answer to `stream` as it arrives, and returns the whole
 * answer with why the model stopped, such as `length` when it ran out of tokens.
 */
export async function answerPage(
	request: PageRequest,
	ask: (input: {
		prompt: PagePrompt;
		stream: PageAnswerStream;
		attempt: number;
	}) => Promise<{ answer: string; finishReason: string | null | undefined }>
): Promise<PageAnswer> {
	const refresh = !request.chapter && needsRefresh(request.context);
	const prompt = buildPagePrompt({ ...request, chapter: request.chapter, refresh });
	let lastError: unknown;
	for (let attempt = 0; attempt < 2; attempt++) {
		const stream = new PageAnswerStream(request.texts, request.onTranslation);
		const { answer, finishReason } = await ask({ prompt, stream, attempt });
		try {
			return parsePageAnswer(answer, request.texts, refresh);
		} catch (error) {
			if (!(error instanceof TranslationFormatError)) throw error;
			console.warn('Yomi: unexpected answer from the translator', {
				attempt,
				error: error.message,
				finishReason,
				answer
			});
			lastError = error;
		}
	}
	throw lastError;
}
