import { z } from 'zod';
import type { TextTranslator } from '../pipeline';
import { getSeriesContext, putSeriesContext } from '../storage/database';
import type { TargetLanguage } from './languages';
import type { PageTranslator } from './page-prompt';

export const GlossaryEntry = z.object({
	source: z.string().describe('Name or term as written in Japanese'),
	target: z.string().describe('Its translation, used every time it appears')
});

export type GlossaryEntry = z.infer<typeof GlossaryEntry>;

export interface PageLine {
	readonly source: string;
	readonly translation: string;
}

/** What an LLM translator remembers about a series between pages. */
export interface SeriesContext {
	readonly series: string;
	readonly chapter: string;
	readonly summary: string;
	readonly glossary: readonly GlossaryEntry[];
	/** The last pages read, oldest first. */
	readonly recentPages: readonly (readonly PageLine[])[];
	readonly pagesSinceRefresh: number;
}

export interface SeriesLocation {
	readonly series: string;
	readonly chapter: string;
}

const RECENT_PAGES = 2;
const REFRESH_EVERY = 4;
const MAX_GLOSSARY = 30;

/**
 * Identifies the series and chapter of a reader page from its URL. The series is the host and the
 * path up to the first segment with a digit, so `/manga/one-piece/chapter-12` reads as series
 * `/manga/one-piece`; the chapter is the whole path.
 */
export function locateSeries(pageUrl: string): SeriesLocation {
	const url = new URL(pageUrl);
	const segments = url.pathname.split('/').filter(Boolean);
	const firstNumbered = segments.findIndex((segment) => /\d/.test(segment));
	const seriesPath = firstNumbered === -1 ? segments : segments.slice(0, firstNumbered);
	return {
		series: `${url.host}/${seriesPath.join('/')}`,
		chapter: `${url.host}${url.pathname}`
	};
}

function chapterNumber(chapter: string): number | undefined {
	const numbers = chapter.match(/\d+/g);
	return numbers ? Number(numbers.at(-1)) : undefined;
}

export function emptyContext(location: SeriesLocation): SeriesContext {
	return { ...location, summary: '', glossary: [], recentPages: [], pagesSinceRefresh: 0 };
}

/**
 * The context to translate a page of `location` with. Moving to the next chapter keeps the recent
 * pages; any other chapter change is a jump and drops them. The summary and glossary stay.
 */
export function contextFor(
	stored: SeriesContext | undefined,
	location: SeriesLocation
): SeriesContext {
	if (!stored) return emptyContext(location);
	if (stored.chapter === location.chapter) return stored;
	const previous = chapterNumber(stored.chapter);
	const next = chapterNumber(location.chapter);
	const isNext = previous !== undefined && next === previous + 1;
	return { ...stored, chapter: location.chapter, recentPages: isNext ? stored.recentPages : [] };
}

/**
 * The context without an earlier translation of these same texts. A page translated again, as
 * after adding a glossary term, would otherwise get its old translation as a previous page, and
 * the model copies it.
 */
export function withoutPage(context: SeriesContext, texts: readonly string[]): SeriesContext {
	return {
		...context,
		recentPages: context.recentPages.filter(
			(page) =>
				page.length !== texts.length || page.some((line, index) => line.source !== texts[index])
		)
	};
}

/**
 * The context without earlier translations of these texts, for translating one of them again. The
 * page can have changed since, so its lines leave the recent pages one by one.
 */
function withoutLines(context: SeriesContext, texts: readonly string[]): SeriesContext {
	return {
		...context,
		recentPages: context.recentPages
			.map((page) => page.filter((line) => !texts.includes(line.source)))
			.filter((page) => page.length > 0)
	};
}

export function needsRefresh(context: SeriesContext): boolean {
	return context.summary === '' || context.pagesSinceRefresh >= REFRESH_EVERY;
}

function mergeGlossary(
	current: readonly GlossaryEntry[],
	updates: readonly GlossaryEntry[]
): GlossaryEntry[] {
	const bySource = new Map(current.map((entry) => [entry.source, entry]));
	for (const entry of updates) {
		if (entry.source.trim() && entry.target.trim()) bySource.set(entry.source, entry);
	}
	return [...bySource.values()].slice(-MAX_GLOSSARY);
}

/** Records a translated page, and the new summary and glossary when the model refreshed them. */
export function recordPage(
	context: SeriesContext,
	page: readonly PageLine[],
	refresh?: { summary: string; glossary: readonly GlossaryEntry[] }
): SeriesContext {
	return {
		...context,
		summary: refresh?.summary ?? context.summary,
		glossary: refresh ? mergeGlossary(context.glossary, refresh.glossary) : context.glossary,
		recentPages: [...context.recentPages, page].slice(-RECENT_PAGES),
		pagesSinceRefresh: refresh ? 0 : context.pagesSinceRefresh + 1
	};
}

export function nanoSeriesKey(series: string, target: TargetLanguage): string {
	return `nano:${target}:${series}`;
}

/**
 * Translates each page with the series context, and records the page in it afterwards. One text
 * translated again gets the same context and records nothing.
 */
export function withSeriesContext(
	location: SeriesLocation,
	target: TargetLanguage,
	translator: PageTranslator,
	incognito: boolean
): TextTranslator {
	const readContext = async () => contextFor(await getSeriesContext(location.series), location);
	const page: TextTranslator['page'] = async (texts, onTranslation) => {
		const context = await readContext();
		const answer = await translator.translatePage({
			texts,
			target,
			context,
			onTranslation
		});
		const lines = texts.map((source, index) => ({
			source,
			translation: answer.translations[index] ?? ''
		}));
		if (!incognito)
			await putSeriesContext({
				...recordPage(context, lines, answer.refresh),
				savedAt: Date.now()
			});
		return answer.translations;
	};
	return {
		page,
		bubble: async (input) =>
			translator.translateBubble({
				...input,
				target,
				context: withoutLines(await readContext(), input.texts)
			})
	};
}
