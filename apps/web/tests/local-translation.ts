import {
	contextFor,
	detectExecutionProvider,
	LOCAL_MODELS,
	LocalTranslator,
	locateSeries,
	modelLibraryPath,
	recordPage,
	TranslationFormatError,
	type ChapterNotes,
	type LocalModelReply,
	type SeriesContext
} from '@yomi/engine';
import reference from '../src/playground/openmantra-text.json';

/** Three pages of three series, each series read in order with its own context. */
const series = [
	['balloon_dream/007', 'balloon_dream/008', 'balloon_dream/009'],
	['tencho_isoro/020', 'tencho_isoro/021', 'tencho_isoro/029'],
	['tojime_no_siora/004', 'tojime_no_siora/006', 'tojime_no_siora/007']
] as const satisfies readonly (readonly (keyof typeof reference)[])[];
const warmUpPage = 'tojime_no_siora/010' satisfies keyof typeof reference;
/** Names and recurring terms of each series, from OpenMantra's text, to compare how each run translates them. */
const recurringTerms: Record<string, readonly string[]> = {
	balloon_dream: ['相川', '園山みずき', '部長', '風船'],
	tencho_isoro: ['店長'],
	tojime_no_siora: ['トルティヤー', 'ビル', 'レーネ', '閉じ眼']
};
const target = 'es';

function requireValue<T>(value: T | null | undefined, name: string): T {
	if (value == null) throw new Error(`Missing ${name}`);
	return value;
}

const run = requireValue(document.querySelector<HTMLButtonElement>('#run'), 'run button');
const status = requireValue(document.querySelector('[role="status"]'), 'status');
const output = requireValue(document.querySelector('pre'), 'output');
const query = new URLSearchParams(location.search);
const rounds = Number(query.get('rounds') ?? '1');
/** `prepared` reads each series' pages before translating them, as a prepared chapter does. */
const chapters = query.get('chapters') === 'prepared' ? 'prepared' : 'rolling';
const model = requireValue(
	LOCAL_MODELS.find(({ name }) => name === 'Qwen3 4B'),
	'Qwen3 4B'
);

function rounded(value: number, digits = 0): number {
	const scale = 10 ** digits;
	return Math.round(value * scale) / scale;
}

function median(values: readonly number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2
		? (sorted[middle] ?? 0)
		: ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/**
 * Chrome compiles a pipeline that `createComputePipeline` asks for on the GPU process's main
 * thread, which also draws every tab, so each one the model compiles that way freezes the screen.
 */
let synchronousPipelines = 0;

/** The answers of the page being translated. */
let replies: LocalModelReply[] = [];

function requests(): unknown[] {
	return replies.map(({ attempt, finishReason, ms, usage, answer }) => ({
		attempt,
		finishReason,
		answer: finishReason === 'stop' ? undefined : answer,
		ms: rounded(ms),
		promptTokens: usage?.prompt_tokens,
		completionTokens: usage?.completion_tokens,
		timeToFirstTokenMs: usage && rounded(usage.extra.time_to_first_token_s * 1000),
		prefillTokensPerS: usage && rounded(usage.extra.prefill_tokens_per_s, 1),
		decodeTokensPerS: usage && rounded(usage.extra.decode_tokens_per_s, 1),
		grammarInitMs: usage?.extra.grammar_init_s && rounded(usage.extra.grammar_init_s * 1000, 1),
		grammarPerTokenMs:
			usage?.extra.grammar_per_token_s && rounded(usage.extra.grammar_per_token_s * 1000, 2)
	}));
}

let failedPages = 0;
const pagesWithoutRefresh: { ms: number; firstTranslationMs: number }[] = [];
const preparations: { series: string; ms: number; notes: ChapterNotes }[] = [];
/** Each translation of a text that holds a recurring term, by term. */
const termTranslations = new Map<string, { page: string; ja: string; translation: string }[]>();

async function prepareChapter(
	translator: LocalTranslator,
	pages: readonly (keyof typeof reference)[]
): Promise<ChapterNotes | undefined> {
	if (chapters === 'rolling') return undefined;
	replies = [];
	const start = performance.now();
	const notes = await translator.readChapter({
		pages: pages.map((page) => reference[page].map(({ ja }) => ja)),
		target,
		signal: new AbortController().signal,
		onBatch: () => {}
	});
	preparations.push({
		series: pages[0]?.split('/')[0] ?? '',
		ms: rounded(performance.now() - start),
		notes
	});
	return notes;
}

async function translateSeries(
	translator: LocalTranslator,
	pages: readonly (keyof typeof reference)[],
	round: number
): Promise<unknown[]> {
	const location = locateSeries(`https://benchmark.test/${round}/${pages[0]?.split('/')[0]}/1`);
	let context: SeriesContext = contextFor(undefined, location);
	const chapter = await prepareChapter(translator, pages);
	const terms = recurringTerms[pages[0]?.split('/')[0] ?? ''] ?? [];
	const rows = [];
	for (const page of pages) {
		const lines = reference[page];
		const texts = lines.map(({ ja }) => ja);
		replies = [];
		const start = performance.now();
		let firstTranslationMs: number | undefined;
		const answer = await translator
			.translatePage({
				texts,
				target,
				context,
				chapter,
				onTranslation: () => (firstTranslationMs ??= rounded(performance.now() - start))
			})
			.catch((error: unknown) => {
				if (error instanceof TranslationFormatError) return error;
				throw error;
			});
		const ms = rounded(performance.now() - start);
		if (answer instanceof TranslationFormatError) {
			rows.push({
				page,
				texts: texts.length,
				ms,
				firstTranslationMs,
				requests: requests(),
				error: answer.message
			});
			failedPages++;
			continue;
		}
		if (firstTranslationMs === undefined) throw new Error(`No translation of ${page} streamed`);
		if (!answer.refresh) pagesWithoutRefresh.push({ ms, firstTranslationMs });
		for (const [index, ja] of texts.entries()) {
			for (const term of terms.filter((candidate) => ja.includes(candidate))) {
				const translations = termTranslations.get(term) ?? [];
				translations.push({ page, ja, translation: answer.translations[index] ?? '' });
				termTranslations.set(term, translations);
			}
		}
		context = recordPage(
			context,
			texts.map((source, index) => ({ source, translation: answer.translations[index] ?? '' })),
			answer.refresh
		);
		rows.push({
			page,
			texts: texts.length,
			refresh: answer.refresh,
			ms,
			firstTranslationMs,
			requests: requests(),
			translations: lines.map(({ ja, en }, index) => ({
				ja,
				en,
				translation: answer.translations[index]
			}))
		});
	}
	return rows;
}

async function benchmark(): Promise<void> {
	if ((await detectExecutionProvider()) !== 'webgpu') throw new Error('WebGPU is not available');
	const createComputePipeline = GPUDevice.prototype.createComputePipeline;
	GPUDevice.prototype.createComputePipeline = function (descriptor) {
		synchronousPipelines++;
		return createComputePipeline.call(this, descriptor);
	};
	status.textContent = `Loading ${model.name}`;
	const translator = await LocalTranslator.load(model, `/${modelLibraryPath(model.library)}`, {
		onProgress: (progress) =>
			(status.textContent = `Downloading ${model.name}: ${JSON.stringify(progress)}`),
		onReply: (reply) => replies.push(reply)
	});
	try {
		status.textContent = 'Warming up';
		await translator
			.translatePage({
				texts: reference[warmUpPage].map(({ ja }) => ja),
				target,
				context: contextFor(undefined, locateSeries('https://benchmark.test/warm-up/1')),
				chapter: undefined,
				onTranslation: () => {}
			})
			.catch((error: unknown) => {
				if (!(error instanceof TranslationFormatError)) throw error;
			});
		const results = [];
		for (let round = 0; round < rounds; round++) {
			const pages = [];
			const start = performance.now();
			for (const pagesOfSeries of series) {
				status.textContent = `Round ${round + 1} of ${rounds}: ${pagesOfSeries[0]}`;
				pages.push(...(await translateSeries(translator, pagesOfSeries, round)));
			}
			results.push({ ms: rounded(performance.now() - start), pages });
			output.textContent = JSON.stringify(
				{ model: model.id, userAgent: navigator.userAgent, chapters, results },
				null,
				2
			);
		}
		const roundMs = results.map(({ ms }) => ms);
		output.textContent = JSON.stringify(
			{
				model: model.id,
				userAgent: navigator.userAgent,
				chapters,
				failedPages,
				synchronousPipelines,
				medianRoundMs: median(roundMs),
				pagesWithoutRefresh: {
					count: pagesWithoutRefresh.length,
					medianMs: median(pagesWithoutRefresh.map(({ ms }) => ms)),
					medianFirstTranslationMs: median(
						pagesWithoutRefresh.map(({ firstTranslationMs }) => firstTranslationMs)
					)
				},
				roundMs,
				preparations,
				termTranslations: Object.fromEntries(termTranslations),
				results
			},
			null,
			2
		);
	} finally {
		await translator.unload();
	}
}

run.addEventListener('click', () => {
	run.disabled = true;
	void benchmark().then(
		() => (status.textContent = 'Complete'),
		(error: unknown) => (status.textContent = `Failed: ${String(error)}`)
	);
});
run.disabled = false;
status.textContent = 'Ready';
