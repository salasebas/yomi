import {
	DETECTOR,
	detectExecutionProvider,
	downloadModel,
	mangaOcr,
	PipelineModels,
	readPage,
	useOnnxRuntimeFiles
} from '@yomi/engine';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import {
	CHAPTERS,
	COLOR,
	DEGRADED,
	HORIZONTAL,
	PUBLISHED,
	type Sample
} from '../src/playground/samples';

const samples = [
	...PUBLISHED,
	...CHAPTERS.flatMap(({ pages }) => pages),
	...DEGRADED,
	...COLOR,
	...HORIZONTAL
].filter(({ language }) => language === 'ja');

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

async function readSample(sample: Sample, models: PipelineModels, bubblesOnly: boolean) {
	const response = await fetch(sample.src);
	if (!response.ok) throw new Error(`${sample.src} returned HTTP ${response.status}`);
	const image = await createImageBitmap(await response.blob());
	try {
		return await readPage({ image, models, onEvent: () => {}, bubblesOnly });
	} finally {
		image.close();
	}
}

async function readSamples(): Promise<void> {
	for (const model of [DETECTOR, mangaOcr(provider)]) {
		status.textContent = `Preparing ${model.name}`;
		await downloadModel(model);
	}
	const models = new PipelineModels();
	const pages = [];
	let readMs = 0;
	let referenceCharacters = 0;
	let edits = 0;
	for (const sample of samples) {
		status.textContent = `Reading ${sample.id}`;
		performance.clearMeasures('yomi:read');
		const result = await readSample(sample, models, false);
		const [measure, ...extra] = performance.getEntriesByName('yomi:read', 'measure');
		if (!measure || extra.length > 0) throw new Error(`Expected one yomi:read for ${sample.id}`);
		const pageReadMs = measure.duration;
		const sources = result.regions.map(({ source }) => source);
		const normalizedSources = sources.map(normalize);
		for (const { ja } of sample.reference) {
			const expected = normalize(ja);
			referenceCharacters += [...expected].length;
			edits += Math.min(
				[...expected].length,
				...normalizedSources.map((source) => editDistance(source, expected))
			);
		}
		readMs += pageReadMs;
		pages.push({ id: sample.id, readMs: Math.round(pageReadMs), sources });
	}
	const rasetugari39 = requireValue(
		samples.find(({ id }) => id === 'openmantra-rasetugari-039'),
		'Rasetugari p. 39'
	);
	status.textContent = `Reading only bubbles in ${rasetugari39.id}`;
	const bubblesOnly = await readSample(rasetugari39, models, true);
	output.textContent = JSON.stringify(
		{
			provider,
			crossOriginIsolated,
			readMs: Math.round(readMs),
			referenceCharacters,
			edits,
			characterErrorRate: Math.round((edits / referenceCharacters) * 10_000) / 10_000,
			bubblesOnlyRegionKinds: bubblesOnly.regions.map(({ kind }) => kind),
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
