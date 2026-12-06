import {
	contextFor,
	detectExecutionProvider,
	LOCAL_MODELS,
	LocalTranslator,
	locateSeries,
	MODEL_LIBRARY_DIR,
	recordPage,
	TranslationFormatError,
	type SeriesContext
} from '@yomi/engine';
import { z } from 'zod';
import reference from '../src/playground/openmantra-text.json';

/** Three pages of three series, each series read in order with its own context. */
const series = [
	['balloon_dream/007', 'balloon_dream/008', 'balloon_dream/009'],
	['tencho_isoro/020', 'tencho_isoro/021', 'tencho_isoro/029'],
	['tojime_no_siora/004', 'tojime_no_siora/006', 'tojime_no_siora/007']
] as const satisfies readonly (readonly (keyof typeof reference)[])[];
const warmUpPage = 'tojime_no_siora/010' satisfies keyof typeof reference;
const target = 'es';

function requireValue<T>(value: T | null | undefined, name: string): T {
	if (value == null) throw new Error(`Missing ${name}`);
	return value;
}

const run = requireValue(document.querySelector<HTMLButtonElement>('#run'), 'run button');
const status = requireValue(document.querySelector('[role="status"]'), 'status');
const output = requireValue(document.querySelector('pre'), 'output');
const rounds = Number(new URLSearchParams(location.search).get('rounds') ?? '1');
const model = requireValue(
	LOCAL_MODELS.find(({ name }) => name === 'Qwen3 4B'),
	'Qwen3 4B'
);

/** The detail of each `yomi:local-model` measure that `LocalTranslator` records. */
const RequestDetail = z.object({
	format: z.enum(['json_object', 'grammar']),
	attempt: z.number(),
	finishReason: z.string().optional(),
	usage: z
		.object({
			prompt_tokens: z.number(),
			completion_tokens: z.number(),
			extra: z.object({
				time_to_first_token_s: z.number(),
				prefill_tokens_per_s: z.number(),
				decode_tokens_per_s: z.number(),
				grammar_init_s: z.number().optional(),
				grammar_per_token_s: z.number().optional()
			})
		})
		.optional()
});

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

function requests(): unknown[] {
	return performance.getEntriesByName('yomi:local-model', 'measure').map((entry) => {
		if (!(entry instanceof PerformanceMeasure)) throw new Error('Expected a measure');
		const { format, attempt, finishReason, usage } = RequestDetail.parse(entry.detail);
		return {
			format,
			attempt,
			finishReason,
			ms: rounded(entry.duration),
			promptTokens: usage?.prompt_tokens,
			completionTokens: usage?.completion_tokens,
			timeToFirstTokenMs: usage && rounded(usage.extra.time_to_first_token_s * 1000),
			prefillTokensPerS: usage && rounded(usage.extra.prefill_tokens_per_s, 1),
			decodeTokensPerS: usage && rounded(usage.extra.decode_tokens_per_s, 1),
			grammarInitMs: usage?.extra.grammar_init_s && rounded(usage.extra.grammar_init_s * 1000, 1),
			grammarPerTokenMs:
				usage?.extra.grammar_per_token_s && rounded(usage.extra.grammar_per_token_s * 1000, 2)
		};
	});
}

let failedPages = 0;

async function translateSeries(
	translator: LocalTranslator,
	pages: readonly (keyof typeof reference)[],
	round: number
): Promise<unknown[]> {
	const location = locateSeries(`https://benchmark.test/${round}/${pages[0]?.split('/')[0]}/1`);
	let context: SeriesContext = contextFor(undefined, location);
	const rows = [];
	for (const page of pages) {
		const lines = reference[page];
		const texts = lines.map(({ ja }) => ja);
		performance.clearMeasures('yomi:local-model');
		const start = performance.now();
		const answer = await translator.translatePage({ texts, target, context }).catch((error) => {
			if (error instanceof TranslationFormatError) return error;
			throw error;
		});
		const ms = rounded(performance.now() - start);
		if (answer instanceof TranslationFormatError) {
			rows.push({ page, texts: texts.length, ms, requests: requests(), error: answer.message });
			failedPages++;
			continue;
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
	status.textContent = `Loading ${model.name}`;
	const translator = await LocalTranslator.load(
		model,
		`/${MODEL_LIBRARY_DIR}/${model.library.file}`,
		(progress) => (status.textContent = `Downloading ${model.name}: ${JSON.stringify(progress)}`)
	);
	try {
		status.textContent = 'Warming up';
		await translator
			.translatePage({
				texts: reference[warmUpPage].map(({ ja }) => ja),
				target,
				context: contextFor(undefined, locateSeries('https://benchmark.test/warm-up/1'))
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
				{ model: model.id, userAgent: navigator.userAgent, results },
				null,
				2
			);
		}
		const roundMs = results.map(({ ms }) => ms);
		output.textContent = JSON.stringify(
			{
				model: model.id,
				userAgent: navigator.userAgent,
				failedPages,
				medianRoundMs: median(roundMs),
				roundMs,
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
