import { JSONParser } from '@streamparser/json';
import { z } from 'zod';
import type { GlossaryTerm } from './glossary';
import { LANGUAGE_NAMES, type TargetLanguage } from './languages';
import { NO_NOTES, notesLines, type TranslationNotes } from './notes';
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

export interface PagePrompt {
	readonly system: string;
	readonly user: string;
	/** JSON schema of the expected answer. */
	readonly schema: string;
	/**
	 * The answer's shape without `minLength`, which OpenAI's strict structured outputs reject.
	 * The answer's parser rejects an empty translation either way.
	 */
	readonly apiOutput: z.ZodType;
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

export function recentDialogue(context: SeriesContext): string {
	return context.recentPages
		.map((page) => page.map((line) => line.source + ' → ' + line.translation).join('\n'))
		.join('\n---\n');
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

function contextBlock(context: SeriesContext, terms: readonly GlossaryTerm[]): string {
	const overlapsReaderTerm = (source: string) =>
		terms.some((term) => source.includes(term.source) || term.source.includes(source));
	const parts: string[] = [];
	if (context.summary) parts.push(`Story so far: ${context.summary}`);
	const glossary = context.glossary.filter((entry) => !overlapsReaderTerm(entry.source));
	if (glossary.length > 0) {
		parts.push(
			`Glossary (always translate these the same way):\n${glossary
				.map((entry) => `- ${entry.source} → ${entry.target}`)
				.join('\n')}`
		);
	}
	const recentPages = context.recentPages
		.map((page) => page.filter((line) => !overlapsReaderTerm(line.source)))
		.filter((page) => page.length > 0);
	if (recentPages.length > 0) {
		parts.push(`Previous pages:\n${recentDialogue({ ...context, recentPages })}`);
	}
	return parts.join('\n\n');
}

/**
 * Opens with what changes least: the instructions, the reader's notes, then the reader's terms
 * that appear on the page, sorted. It stays the same up to the series context while those terms
 * and notes do not change.
 */
function systemPrompt(input: {
	task: string;
	target: TargetLanguage;
	context: SeriesContext;
	terms: readonly GlossaryTerm[];
	notes: TranslationNotes;
}): string {
	return [
		`You translate Japanese manga into ${LANGUAGE_NAMES[input.target]}.`,
		input.task,
		notesBlock(input.notes),
		termsBlock(input.terms),
		contextBlock(input.context, input.terms)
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
	terms: readonly GlossaryTerm[];
	notes: TranslationNotes;
}): PagePrompt {
	const system = systemPrompt({
		...input,
		task:
			'You receive the numbered texts of one page in reading order. Translate every text into natural, ' +
			`spoken ${LANGUAGE_NAMES[input.target]} that fits a speech bubble. Keep the tone of each character, sound ` +
			'effects as sound effects, and names consistent with the glossary. Answer with JSON only: ' +
			'`translations` maps the number of every text to its translation.'
	});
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

/**
 * Spanish and English run up to about four characters per Japanese one; a translation far past
 * that is a model repeating itself, not a translation.
 */
function isRunaway(translation: string, source: string, terms: readonly GlossaryTerm[]): boolean {
	let limit = 40 + 10 * source.length;
	if (translation.length <= limit) return false;
	for (const term of terms) {
		const expansion = term.target.length - 10 * term.source.length;
		if (expansion <= 0) continue;
		const matches =
			Math.min(source.split(term.source).length, translation.split(term.target).length) - 1;
		limit += matches * expansion;
	}
	return translation.length > limit;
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

	constructor(
		texts: readonly string[],
		onTranslation: TranslationListener,
		terms: readonly GlossaryTerm[] = []
	) {
		this.parser.onValue = ({ key, value }) => {
			const index = Number(key) - 1;
			const source = texts[index];
			if (typeof value !== 'string' || source === undefined) return;
			const translation = value.trim();
			if (translation && !isRunaway(translation, source, terms)) onTranslation(index, translation);
		};
		// JSONParser throws from `write` unless `onError` is set. After an error or the end of the
		// JSON, it reports no more values.
		this.parser.onError = () => {};
	}

	write(delta: string): void {
		let json = delta;
		if (!this.inJson) {
			this.head += delta;
			json = this.head.replace(LEADING_REASONING, '').trimStart();
			if (!json.startsWith('{')) return;
			this.inJson = true;
		}
		this.parser.write(json);
	}
}

function parseJsonAnswer(raw: string): unknown {
	try {
		return JSON.parse(raw.replace(LEADING_REASONING, ''));
	} catch {
		throw new TranslationFormatError('The model did not answer with JSON');
	}
}

/** Parses the model's answer to `texts`; every text must come back exactly once. */
export function parsePageAnswer(
	raw: string,
	texts: readonly string[],
	refresh: boolean,
	terms: readonly GlossaryTerm[] = []
): PageAnswer {
	return validatePageAnswer(parseJsonAnswer(raw), texts, refresh, terms);
}

export function validatePageAnswer(
	json: unknown,
	texts: readonly string[],
	refresh: boolean,
	terms: readonly GlossaryTerm[] = []
): PageAnswer {
	const count = texts.length;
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
		isRunaway(text ?? '', texts[index] ?? '', terms) ? [index + 1] : []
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
 * One request for text `index` of a page: every text of the page, the others with their current
 * translations, so names and tone match the rest of the page. The text to translate comes without
 * its current translation, which the model would copy.
 */
export function buildBubblePrompt(input: {
	texts: readonly string[];
	translations: readonly string[];
	index: number;
	target: TargetLanguage;
	context: SeriesContext;
	terms: readonly GlossaryTerm[];
	notes: TranslationNotes;
}): PagePrompt {
	const system = systemPrompt({
		...input,
		task:
			'You receive the numbered texts of one page in reading order, with the translations they have ' +
			'so far. Translate only the text you are asked for into natural, spoken ' +
			`${LANGUAGE_NAMES[input.target]} that fits a speech bubble and the rest of the page. Keep the ` +
			'tone of its character, and names consistent with the glossary. Answer with JSON only: ' +
			'`translation` is the translation of that text.'
	});
	const lines = input.texts.map((text, index) => {
		const translation = index === input.index ? '' : input.translations[index];
		return `${index + 1}. ${text}${translation ? ` → ${translation}` : ''}`;
	});
	return {
		system,
		user: `${lines.join('\n')}\n\nTranslate text ${input.index + 1}.`,
		schema: JSON.stringify(z.toJSONSchema(BubbleOutput)),
		apiOutput: z.object({ translation: z.string() }),
		maxTokens: 80 + 4 * (input.texts[input.index] ?? '').length
	};
}

/** Parses the model's answer to `buildBubblePrompt` for the text `source`. */
export function parseBubbleAnswer(
	raw: string,
	source: string,
	terms: readonly GlossaryTerm[] = []
): string {
	const parsed = BubbleOutput.safeParse(parseJsonAnswer(raw));
	if (!parsed.success) {
		throw new TranslationFormatError(`Unexpected answer: ${parsed.error.message}`);
	}
	const translation = parsed.data.translation.trim();
	if (!translation) throw new TranslationFormatError('The model left the text out');
	if (isRunaway(translation, source, terms)) {
		throw new TranslationFormatError('The translation ran away');
	}
	return translation;
}

/** The texts of one page to translate, with what the translator knows about the series. */
export interface PageRequest {
	readonly texts: readonly string[];
	readonly target: TargetLanguage;
	readonly context: SeriesContext;

	/**
	 * Gets each translation as soon as the model has written it; when the answer fails its check,
	 * the retry reports every text again.
	 */
	readonly onTranslation: TranslationListener;
}

export interface LocalInstructions {
	readonly terms?: readonly GlossaryTerm[];
	readonly notes?: TranslationNotes;
}

/** Text `index` of a page to translate again, with the page's other texts and translations. */
export interface BubbleRequest {
	readonly texts: readonly string[];
	readonly translations: readonly string[];
	readonly index: number;
	readonly target: TargetLanguage;
	readonly context: SeriesContext;
}

/** A translator that answers a whole page, or one text of it, in one request. */
export interface PageTranslator {
	translatePage(request: PageRequest): Promise<PageAnswer>;
	translateBubble(request: BubbleRequest): Promise<string>;
}

/**
 * Sends the prompt, writes each piece of the answer to `stream` as it arrives, and returns the
 * whole answer with why the model stopped, such as `length` when it ran out of tokens.
 */
export type AskModel = (input: {
	prompt: PagePrompt;
	stream: Pick<PageAnswerStream, 'write'>;
	attempt: number;
}) => Promise<{ answer: string; finishReason: string | null | undefined }>;

/** Asks for an answer, and asks once more when the answer fails its check. */
async function checkedAnswer<T>(input: {
	prompt: PagePrompt;
	ask: AskModel;
	openStream: () => Pick<PageAnswerStream, 'write'>;
	parse: (answer: string) => T;
}): Promise<T> {
	let lastError: unknown;
	for (let attempt = 0; attempt < 2; attempt++) {
		const { answer, finishReason } = await input.ask({
			prompt: input.prompt,
			stream: input.openStream(),
			attempt
		});
		try {
			return input.parse(answer);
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

export function answerPage(
	request: PageRequest,
	ask: AskModel,
	{ terms = [], notes = NO_NOTES }: LocalInstructions = {}
): Promise<PageAnswer> {
	const refresh = needsRefresh(request.context);
	return checkedAnswer({
		prompt: buildPagePrompt({ ...request, terms, notes, refresh }),
		ask,
		openStream: () => new PageAnswerStream(request.texts, request.onTranslation, terms),
		parse: (answer) => parsePageAnswer(answer, request.texts, refresh, terms)
	});
}

export function answerBubble(
	request: BubbleRequest,
	ask: AskModel,
	{ terms = [], notes = NO_NOTES }: LocalInstructions = {}
): Promise<string> {
	return checkedAnswer({
		prompt: buildBubblePrompt({ ...request, terms, notes }),
		ask,
		openStream: () => ({ write() {} }),
		parse: (answer) => parseBubbleAnswer(answer, request.texts[request.index] ?? '', terms)
	});
}
