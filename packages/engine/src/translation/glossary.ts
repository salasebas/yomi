import { z } from 'zod';

export const MAX_TERM_LENGTH = 100;
export const MAX_TERM_NOTE_LENGTH = 200;

/** A name or word the reader wants translated one way, written by the reader. */
export const GlossaryTerm = z.object({
	source: z.string().trim().min(1).max(MAX_TERM_LENGTH),
	target: z.string().trim().min(1).max(MAX_TERM_LENGTH),
	/** Context for the local model, such as who a name belongs to; empty when there is none. */
	note: z.string().trim().max(MAX_TERM_NOTE_LENGTH).default(''),
	/** The hostname the term applies to, or empty when it applies on every site. */
	site: z.string().trim().toLowerCase().default('')
});

export type GlossaryTerm = z.infer<typeof GlossaryTerm>;

/** What identifies a term: one translation per source text and site. */
export type GlossaryTermKey = Pick<GlossaryTerm, 'source' | 'site'>;

/**
 * The terms that apply on `site` and appear in `texts`. A term for the site replaces a term for
 * every site with the same source. Sorted by source, so the same terms always produce the same
 * prompt.
 */
export function termsForPage(input: {
	terms: readonly GlossaryTerm[];
	texts: readonly string[];
	site: string;
}): GlossaryTerm[] {
	const bySource = new Map<string, GlossaryTerm>();
	for (const term of input.terms) {
		if (term.site !== '' && term.site !== input.site) continue;
		if (!input.texts.some((text) => text.includes(term.source))) continue;
		const other = bySource.get(term.source);
		if (!other || other.site === '') bySource.set(term.source, term);
	}
	return [...bySource.values()].sort((a, b) =>
		a.source < b.source ? -1 : a.source > b.source ? 1 : 0
	);
}

const GlossaryFile = z.object({
	format: z.literal('yomi-glossary'),
	version: z.literal(1),
	terms: z.array(GlossaryTerm)
});

export class GlossaryFileError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'GlossaryFileError';
	}
}

/** The JSON file a glossary exports to and imports from. */
export function serializeGlossary(terms: readonly GlossaryTerm[]): string {
	return `${JSON.stringify({ format: 'yomi-glossary', version: 1, terms: [...terms] } satisfies z.input<typeof GlossaryFile>, null, '\t')}\n`;
}

export function parseGlossaryFile(text: string): GlossaryTerm[] {
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch {
		throw new GlossaryFileError('The file is not JSON.');
	}
	const parsed = GlossaryFile.safeParse(json);
	if (!parsed.success) {
		throw new GlossaryFileError(
			`The file is not a Yomi glossary: ${z.prettifyError(parsed.error)}`
		);
	}
	return parsed.data.terms;
}

/** Placeholder `index` stands for a term while Chrome's translator works on the text. */
function placeholder(index: number): string {
	return `{${index}}`;
}

function count(text: string, part: string): number {
	return text.split(part).length - 1;
}

interface ProtectedText {
	readonly text: string;
	readonly terms: readonly { readonly placeholder: string; readonly target: string }[];
}

/** Replaces each term in `text` with a numbered placeholder, the longest source first. */
function protect(text: string, terms: readonly GlossaryTerm[]): ProtectedText {
	const longestFirst = [...terms].sort((a, b) => b.source.length - a.source.length);
	let result = text;
	const used: { placeholder: string; target: string }[] = [];
	for (const term of longestFirst) {
		if (!result.includes(term.source)) continue;
		const marker = placeholder(used.length + 1);
		result = result.replaceAll(term.source, marker);
		used.push({ placeholder: marker, target: term.target });
	}
	return { text: result, terms: used };
}

/** The translation with each term's target in place of its placeholder, or undefined if one was lost. */
function restore(translation: string, original: ProtectedText): string | undefined {
	let result = translation;
	for (const term of original.terms) {
		if (count(translation, term.placeholder) !== count(original.text, term.placeholder)) {
			return undefined;
		}
		result = result.replaceAll(term.placeholder, term.target);
	}
	return result;
}

/**
 * Translates `texts` with a translator that takes no instructions, such as Chrome's: each term
 * becomes a numbered placeholder before translating and its target after. A text whose
 * placeholders did not all come back is translated again without them.
 */
export async function translateWithTerms(input: {
	texts: readonly string[];
	terms: readonly GlossaryTerm[];
	translate: (texts: readonly string[]) => Promise<readonly string[]>;
}): Promise<string[]> {
	if (input.terms.length === 0) return [...(await input.translate(input.texts))];
	const protectedTexts = input.texts.map((text) => protect(text, input.terms));
	const translations = await input.translate(protectedTexts.map((text) => text.text));
	const restored = protectedTexts.map((text, index) => restore(translations[index] ?? '', text));
	const lost = restored.flatMap((text, index) => (text === undefined ? [index] : []));
	if (lost.length === 0) return restored.filter((text) => text !== undefined);
	const retried = await input.translate(lost.map((index) => input.texts[index] ?? ''));
	return restored.map((text, index) => text ?? retried[lost.indexOf(index)] ?? '');
}
