import {
	DETECTOR,
	detectExecutionProvider,
	downloadModel,
	PipelineModels,
	readPage,
	SOURCE_LANGUAGES,
	textReader,
	useOnnxRuntimeFiles,
	type SourceLanguage
} from '@yomi/engine';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import {
	CHAPTERS,
	COLOR,
	DEGRADED,
	HORIZONTAL,
	OTHER_LANGUAGES,
	PUBLISHED
} from '../src/playground/samples';

const samples = [
	...PUBLISHED,
	...CHAPTERS.flatMap(({ pages }) => pages),
	...DEGRADED,
	...COLOR,
	...HORIZONTAL,
	...OTHER_LANGUAGES
];

function requireValue<T>(value: T | null | undefined, name: string): T {
	if (value == null) throw new Error(`Missing ${name}`);
	return value;
}

const run = requireValue(document.querySelector<HTMLButtonElement>('#run'), 'run button');
const status = requireValue(document.querySelector('[role="status"]'), 'status');
const output = requireValue(document.querySelector('pre'), 'output');

useOnnxRuntimeFiles({ mjs: ortMjs, wasm: ortWasm });
const provider = await detectExecutionProvider();

/** Compares text the way manga-ocr writes it: NFKC, no whitespace, `…` as three dots. */
function normalize(text: string): string {
	return text.normalize('NFKC').replace(/\s+/g, '').replace(/…/g, '...');
}

function editDistance(a: string, b: string): number {
	const target = [...b];
	let previous = Array.from({ length: target.length + 1 }, (_, index) => index);
	for (const [row, char] of [...a].entries()) {
		const current = [row + 1];
		target.forEach((other, column) => {
			current.push(
				Math.min(
					previous[column + 1] + 1,
					current[column] + 1,
					previous[column] + (char === other ? 0 : 1)
				)
			);
		});
		previous = current;
	}
	return previous[target.length];
}

async function readSamples(): Promise<void> {
	const models = [DETECTOR, ...SOURCE_LANGUAGES.map((language) => textReader(language, provider))];
	for (const model of models) {
		status.textContent = `Preparing ${model.name}`;
		await downloadModel(model);
	}
	const pipeline = new PipelineModels();
	const pages = [];
	const emptyTotals = () => ({ readMs: 0, referenceCharacters: 0, edits: 0 });
	const languages = { ja: emptyTotals(), ko: emptyTotals(), zh: emptyTotals() } satisfies Record<
		SourceLanguage,
		ReturnType<typeof emptyTotals>
	>;
	for (const sample of samples) {
		const language = languages[sample.language];
		status.textContent = `Reading ${sample.id}`;
		performance.clearMeasures('yomi:read');
		const response = await fetch(sample.src);
		if (!response.ok) throw new Error(`${sample.src} returned HTTP ${response.status}`);
		const result = await readPage(
			await createImageBitmap(await response.blob()),
			sample.language,
			pipeline,
			() => {}
		);
		const [measure, ...extra] = performance.getEntriesByName('yomi:read', 'measure');
		if (!measure || extra.length > 0) throw new Error(`Expected one yomi:read for ${sample.id}`);
		const pageReadMs = measure.duration;
		const sources = result.regions.map(({ source }) => source);
		const normalizedSources = sources.map(normalize);
		for (const line of sample.reference) {
			const expected = normalize(line.source);
			language.referenceCharacters += [...expected].length;
			language.edits += Math.min(
				[...expected].length,
				...normalizedSources.map((source) => editDistance(source, expected))
			);
		}
		language.readMs += pageReadMs;
		pages.push({ id: sample.id, readMs: Math.round(pageReadMs), sources });
	}
	output.textContent = JSON.stringify(
		{
			provider,
			crossOriginIsolated,
			languages: Object.fromEntries(
				Object.entries(languages).map(([language, totals]) => [
					language,
					{
						readMs: Math.round(totals.readMs),
						referenceCharacters: totals.referenceCharacters,
						edits: totals.edits,
						characterErrorRate:
							Math.round((totals.edits / totals.referenceCharacters) * 10_000) / 10_000
					}
				])
			),
			pages
		},
		null,
		2
	);
}

run.addEventListener('click', () => {
	run.disabled = true;
	void readSamples().then(
		() => (status.textContent = 'Complete'),
		(error: unknown) => (status.textContent = String(error))
	);
});
run.disabled = false;
status.textContent = 'Ready';
