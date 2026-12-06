import {
	detectExecutionProvider,
	downloadModel,
	pipelineModels,
	useOnnxRuntimeFiles
} from '@yomi/engine';
import { JobRunner } from '@yomi/reader/run-job';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { CHAPTERS, COLOR, DEGRADED, HORIZONTAL, PUBLISHED } from '../src/playground/samples';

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

async function readSamples(): Promise<void> {
	for (const model of pipelineModels(provider)) {
		status.textContent = `Preparing ${model.name}`;
		await downloadModel(model);
	}
	const runner = new JobRunner({
		modelLibraryUrl: () => '',
		chromeTranslator: {
			availability: async () => 'available',
			translate: async (texts) => [...texts]
		}
	});
	const runId = crypto.randomUUID().replace(/[0-9-]/g, '');
	const pages = [];
	let readMs = 0;
	let referenceCharacters = 0;
	let edits = 0;
	for (const sample of samples) {
		status.textContent = `Reading ${sample.id}`;
		performance.clearMeasures('yomi:read');
		const imageUrl = new URL(sample.src, location.href);
		imageUrl.searchParams.set('run', runId);
		const result = await runner.run(
			{
				imageUrl: imageUrl.href,
				pageUrl: new URL(`/ocr-quality/${runId}/${sample.id}`, location.href).href,
				targetLanguage: 'es',
				translator: 'chrome',
				localModel: '',
				force: true
			},
			() => {}
		);
		const [measure, ...extra] = performance.getEntriesByName('yomi:read', 'measure');
		if (!measure || extra.length > 0) throw new Error(`Expected one yomi:read for ${sample.id}`);
		const pageReadMs = measure.duration;
		const sources = result.page.regions.map(({ source }) => source);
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
	output.textContent = JSON.stringify(
		{
			provider,
			crossOriginIsolated,
			readMs: Math.round(readMs),
			referenceCharacters,
			edits,
			characterErrorRate: Math.round((edits / referenceCharacters) * 10_000) / 10_000,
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
