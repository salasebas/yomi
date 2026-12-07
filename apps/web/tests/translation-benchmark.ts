import {
	chromeTranslatorAvailability,
	createChromeTranslator,
	detectExecutionProvider,
	downloadedBytes,
	downloadModel,
	LOCAL_MODELS,
	MODEL_LIBRARY_DIR,
	modelSize,
	pipelineModels,
	TEXT_SEGMENTER,
	useOnnxRuntimeFiles,
	type TextRemoval
} from '@yomi/engine';
import { isResultOf, type TranslatorKind } from '@yomi/reader/job';
import { JobRunner } from '@yomi/reader/run-job';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';

const cases = [
	{ sample: 'openmantra-tojime_no_siora-004', series: 'tojime' },
	{ sample: 'openmantra-tojime_no_siora-007', series: 'tojime' },
	{ sample: 'openmantra-balloon_dream-009', series: 'balloon' },
	{ sample: 'variant-tencho_isoro-020-q12', series: 'tencho' },
	{ sample: 'variant-tojime_no_siora-009-011-strip', series: 'tojime' }
] as const;
const stages = ['detect', 'read', 'translate', 'clean'] as const;
const targetLanguage = 'es';

function requireValue<T>(value: T | null | undefined, name: string): T {
	if (value == null) throw new Error(`Missing ${name}`);
	return value;
}

const prepare = requireValue(
	document.querySelector<HTMLButtonElement>('#prepare'),
	'prepare button'
);
const chrome = requireValue(document.querySelector<HTMLButtonElement>('#chrome'), 'Chrome button');
const qwen = requireValue(document.querySelector<HTMLButtonElement>('#qwen'), 'Qwen button');
const textMask = requireValue(
	document.querySelector<HTMLInputElement>('#text-mask'),
	'text mask checkbox'
);
const status = requireValue(document.querySelector('[role="status"]'), 'status');
const output = requireValue(document.querySelector('pre'), 'output');
const model = requireValue(
	LOCAL_MODELS.find(({ name }) => name === 'Qwen3 4B'),
	'Qwen3 4B'
);

useOnnxRuntimeFiles({ mjs: ortMjs, wasm: ortWasm });
const provider = await detectExecutionProvider();
const models = [...pipelineModels(provider), TEXT_SEGMENTER];

function milliseconds(duration: number): number {
	return Math.round(duration * 100) / 100;
}

async function fingerprint(value: unknown): Promise<string> {
	const bytes = new TextEncoder().encode(JSON.stringify(value));
	const digest = await crypto.subtle.digest('SHA-256', bytes);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verifyModels(includeQwen: boolean): Promise<void> {
	for (const required of includeQwen ? [...models, model] : models) {
		if ((await downloadedBytes(required)) !== modelSize(required))
			throw new Error(`Missing ${required.name}. Select Prepare models first.`);
	}
}

async function benchmark(translator: TranslatorKind, textRemoval: TextRemoval): Promise<void> {
	await verifyModels(translator === 'local');
	const bubbleMs: number[] = [];
	let chromeSession: Promise<Translator> | undefined;
	let createChromeMs: number | undefined;
	const runner = new JobRunner({
		modelLibraryUrl: (localModel) => `/${MODEL_LIBRARY_DIR}/${localModel.library.file}`,
		chromeTranslator: {
			availability: chromeTranslatorAvailability,
			async translate(texts, target) {
				if (!chromeSession) {
					const start = performance.now();
					chromeSession = createChromeTranslator(target);
					await chromeSession;
					createChromeMs = milliseconds(performance.now() - start);
				}
				const ready = await chromeSession;
				const translations: string[] = [];
				for (const text of texts) {
					const start = performance.now();
					translations.push(await ready.translate(text));
					bubbleMs.push(milliseconds(performance.now() - start));
				}
				return translations;
			}
		}
	});
	const runId = crypto.randomUUID().replace(/[0-9-]/g, '');
	const rows: unknown[] = [];
	const started = performance.now();
	const environment = {
		translator,
		textRemoval,
		targetLanguage,
		provider,
		crossOriginIsolated,
		userAgent: navigator.userAgent
	};

	try {
		for (const [index, fixture] of [cases[0], ...cases].entries()) {
			const { sample, series } = fixture;
			const modelState = index === 0 ? 'cold' : 'warm';
			status.textContent = `Running ${index + 1} of ${cases.length + 1} (${modelState}): ${sample}`;
			for (const stage of stages) performance.clearMeasures(`yomi:${stage}`);
			bubbleMs.length = 0;
			const imageUrl = new URL(`/samples/ja/${sample}.jpg`, location.href);
			imageUrl.searchParams.set('benchmark', runId);
			const context = index === 0 ? `cold-${series}` : series;
			const pageUrl = new URL(`/benchmark/${runId}/${context}/1`, location.href);
			const start = performance.now();
			const result = await runner.run(
				{
					kind: 'translate-page',
					imageUrl: imageUrl.href,
					pageUrl: pageUrl.href,
					targetLanguage,
					translator,
					localModel: model.id,
					textRemoval,
					force: true
				},
				() => {}
			);
			const totalMs = milliseconds(performance.now() - start);
			if (!isResultOf(result, 'translate-page'))
				throw new Error(`Expected a translated page, got ${result.kind}`);
			if (result.fromCache || result.page.regions.length === 0)
				throw new Error(`Expected a fresh page with text for ${sample}`);
			const stageMs = Object.fromEntries(
				stages.map((stage) => {
					const entries = performance.getEntriesByName(`yomi:${stage}`, 'measure');
					if (entries.length !== 1 || !entries[0]) throw new Error(`Missing yomi:${stage}`);
					return [stage, milliseconds(entries[0].duration)];
				})
			);
			rows.push({
				sample,
				modelState,
				bubbles: result.page.regions.length,
				totalMs,
				stageMs,
				ocrSha256: await fingerprint(
					result.page.regions.map(({ translation: _translation, ...region }) => region)
				),
				patchSha256: await fingerprint(result.patches.flat()),
				...(translator === 'chrome' && {
					bubbleMs: [...bubbleMs],
					...(index === 0 && { createChromeMs })
				})
			});
			const elapsedMs = milliseconds(performance.now() - started);
			output.textContent = JSON.stringify({ ...environment, elapsedMs, rows }, null, 2);
			if (elapsedMs >= 300_000) throw new Error('Benchmark exceeded five minutes');
		}
	} finally {
		if (chromeSession) (await chromeSession.catch(() => undefined))?.destroy();
	}
}

function start(action: () => Promise<void>, success: string): void {
	prepare.disabled = chrome.disabled = qwen.disabled = true;
	void action().then(
		() => (status.textContent = success),
		(error: unknown) => (status.textContent = String(error))
	);
}

prepare.addEventListener('click', () =>
	start(async () => {
		const availability = await chromeTranslatorAvailability(targetLanguage);
		if (availability === 'downloadable' || availability === 'downloading') {
			status.textContent = 'Preparing the Chrome language pack';
			(await createChromeTranslator(targetLanguage)).destroy();
		}
		for (const required of provider === 'webgpu' ? [...models, model] : models) {
			status.textContent = `Preparing ${required.name}`;
			await downloadModel(required);
		}
	}, 'Models prepared. Reload to run a benchmark.')
);
function removal(): TextRemoval {
	return textMask.checked ? 'text-mask' : 'standard';
}

chrome.addEventListener('click', () => start(() => benchmark('chrome', removal()), 'Complete'));
qwen.addEventListener('click', () => start(() => benchmark('local', removal()), 'Complete'));
prepare.disabled = chrome.disabled = false;
qwen.disabled = provider !== 'webgpu';
status.textContent = 'Ready';
