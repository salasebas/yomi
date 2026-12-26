import { PREVIEWS } from '../src/playground/samples';
import {
	chromeTranslatorAvailability,
	createChromeTranslator,
	detectExecutionProvider,
	downloadedBytes,
	downloadModel,
	LOCAL_MODELS,
	modelLibraryPath,
	modelSize,
	NO_NOTES,
	pipelineModels,
	useOnnxRuntimeFiles
} from '@yomi/engine';
import { decodePatches, drawTranslation } from '@yomi/reader/drawing';
import { fontOf, LetteringPreferences, loadLetteringFont } from '@yomi/reader/lettering';
import { letteringFontUrl } from '../src/playground/lettering-fonts';
import type { TranslatorKind } from '@yomi/reader/job';
import { JobRunner } from '@yomi/reader/run-job';
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';

const baseline = [
	{ sample: 'openmantra-tojime_no_siora-004', series: 'tojime' },
	{ sample: 'openmantra-tojime_no_siora-007', series: 'tojime' },
	{ sample: 'openmantra-balloon_dream-009', series: 'balloon' },
	{ sample: 'variant-tencho_isoro-020-q12', series: 'tencho' },
	{ sample: 'variant-tojime_no_siora-009-011-strip', series: 'tojime' }
] as const;
const usePreviews = new URLSearchParams(location.search).get('set') === 'previews';
const cases = usePreviews ? PREVIEWS.map(({ id }) => ({ sample: id, series: id })) : baseline;
const stages = [
	'queue',
	'lookup',
	'prepare',
	'image',
	'detect',
	'read',
	'translate',
	'clean',
	'save'
] as const;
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
const status = requireValue(document.querySelector('[role="status"]'), 'status');
const output = requireValue(document.querySelector('pre'), 'output');
const model = requireValue(
	LOCAL_MODELS.find(({ name }) => name === 'Qwen3 4B'),
	'Qwen3 4B'
);

useOnnxRuntimeFiles({ mjs: ortMjs, wasm: ortWasm });
const provider = await detectExecutionProvider();
const models = pipelineModels(provider);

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

async function benchmark(translator: TranslatorKind): Promise<void> {
	await verifyModels(translator === 'local');
	const lettering = LetteringPreferences.parse({});
	const font = fontOf(lettering, targetLanguage);
	await loadLetteringFont(font, letteringFontUrl(font), document.fonts);
	const bubbleMs: number[] = [];
	let chromeSession: Promise<Translator> | undefined;
	let createChromeMs: number | undefined;
	const runner = new JobRunner({
		modelLibraryUrl: (library) => `/${modelLibraryPath(library)}`,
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
		targetLanguage,
		provider,
		crossOriginIsolated,
		userAgent: navigator.userAgent
	};

	try {
		const passes = [cases[0], ...cases, ...cases];
		const freshPages = new Map<string, string>();
		for (const [index, fixture] of passes.entries()) {
			const cached = index > cases.length;
			const { sample, series } = fixture;
			const modelState = index === 0 ? 'cold' : 'warm';
			status.textContent = `Running ${index + 1} of ${passes.length} (${cached ? 'saved' : modelState}): ${sample}`;
			for (const stage of stages) performance.clearMeasures(`yomi:${stage}`);
			bubbleMs.length = 0;
			const imageUrl = new URL(`/samples/ja/${sample}.jpg`, location.href);
			imageUrl.searchParams.set('benchmark', runId);
			const context = index === 0 ? `cold-${series}` : series;
			const pageUrl = new URL(`/benchmark/${runId}/${context}/1`, location.href);
			const start = performance.now();
			let firstBubbleMs: number | undefined;
			const result = await runner.run(
				{
					imageUrl: imageUrl.href,
					pageUrl: pageUrl.href,
					pageTitle: document.title,
					targetLanguage,
					translator,
					localModel: model.id,
					notes: NO_NOTES,
					bubblesOnly: false,
					resultLifetime: 'forever',
					cache: cached ? 'read' : 'refresh'
				},
				(report) => {
					if (report.kind === 'bubble') firstBubbleMs ??= milliseconds(performance.now() - start);
				},
				{ incognito: false }
			);
			const totalMs = milliseconds(performance.now() - start);
			if (result.fromCache !== cached || !result.page.regions.length || !result.patches.length)
				throw new Error(
					`Expected a ${cached ? 'saved' : 'fresh'} page with text and patches for ${sample}`
				);
			const drawStart = performance.now();
			const patches = await decodePatches(result.patches);
			try {
				const canvas = new OffscreenCanvas(result.page.width, result.page.height);
				const context = requireValue(canvas.getContext('2d'), 'canvas context');
				drawTranslation(
					context,
					{ page: result.page, patches, targetLanguage },
					{ lettering, scale: 1 }
				);
			} finally {
				for (const patch of patches) patch.bitmap.close();
			}
			const end = performance.now();
			if (!result.provenance || result.provenance.actual === 'none')
				throw new Error(`Missing translator for ${sample}`);
			const pageHash = await fingerprint([result.page, result.provenance]);
			if (cached && freshPages.get(sample) !== pageHash)
				throw new Error(`Saved text, positions or translator details changed for ${sample}`);
			if (!cached) freshPages.set(sample, pageHash);
			const stageMs = Object.fromEntries(
				stages.flatMap((stage) => {
					const entries = performance.getEntriesByName(`yomi:${stage}`, 'measure');
					const expected = cached
						? ['queue', 'lookup', 'image', 'clean'].includes(stage)
						: stage !== 'lookup';
					if (!expected) {
						if (entries.length) throw new Error(`Unexpected yomi:${stage}`);
						return [];
					}
					if (entries.length !== 1 || !entries[0]) throw new Error(`Missing yomi:${stage}`);
					return [[stage, milliseconds(entries[0].duration)]];
				})
			);
			rows.push({
				sample,
				modelState,
				fromCache: result.fromCache,
				selected: result.selected,
				provenance: result.provenance,
				drawMs: milliseconds(end - drawStart),
				throughDrawMs: milliseconds(end - start),
				bubbles: result.page.regions.length,
				totalMs,
				firstBubbleMs,
				stageMs,
				ocrSha256: await fingerprint(
					result.page.regions.map(({ translation: _translation, ...region }) => region)
				),
				patchSha256: await fingerprint(result.patches),
				...(translator === 'chrome' && {
					bubbleMs: [...bubbleMs],
					...(index === 0 && { createChromeMs })
				})
			});
			const elapsedMs = milliseconds(performance.now() - started);
			output.textContent = JSON.stringify({ ...environment, elapsedMs, rows }, null, 2);
			if (elapsedMs >= 60_000 * cases.length)
				throw new Error(`Benchmark exceeded ${cases.length} minutes`);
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
chrome.addEventListener('click', () => start(() => benchmark('chrome'), 'Complete'));
qwen.addEventListener('click', () => start(() => benchmark('local'), 'Complete'));
prepare.disabled = chrome.disabled = false;
qwen.disabled = provider !== 'webgpu';
status.textContent = usePreviews ? `Ready · ${cases.length} manga previews` : 'Ready';
