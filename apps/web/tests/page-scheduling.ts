import '../src/styles/global.css';
import {
	contextFor,
	detectExecutionProvider,
	downloadedBytes,
	downloadModel,
	LOCAL_MODELS,
	locateSeries,
	modelSize,
	NO_NOTES,
	pipelineModels,
	putSeriesContext
} from '@yomi/engine';
import { LetteringPreferences } from '@yomi/reader/lettering';
import type { ReaderSettings } from '@yomi/reader';
import { startInPageReader } from '../src/playground/in-page';

const chapter = [
	'openmantra-tojime_no_siora-004',
	'openmantra-tojime_no_siora-006',
	'openmantra-tojime_no_siora-007',
	'openmantra-tojime_no_siora-012',
	'openmantra-tojime_no_siora-019',
	'openmantra-tojime_no_siora-023'
] as const;
const warmUpPage = 'openmantra-balloon_dream-008';
const target = 4;
const scenarios = ['scroll', 'click'] as const;
type Scenario = (typeof scenarios)[number];

function requireValue<T>(value: T | null | undefined, name: string): T {
	if (value == null) throw new Error(`Missing ${name}`);
	return value;
}

const prepare = requireValue(document.querySelector<HTMLButtonElement>('#prepare'), 'prepare');
const run = requireValue(document.querySelector<HTMLButtonElement>('#run'), 'run');
const status = requireValue(document.querySelector('[role="status"]'), 'status');
const output = requireValue(document.querySelector('pre'), 'output');
const main = requireValue(document.querySelector('main'), 'main');
const query = new URLSearchParams(location.search);
const translator = query.get('translator') ?? 'chrome';
if (translator !== 'chrome' && translator !== 'local')
	throw new Error(`Unknown translator ${translator}`);
const rounds = Number(query.get('rounds') ?? '3');
if (!Number.isSafeInteger(rounds) || rounds < 1) throw new Error('Expected a positive round count');
const localModel = requireValue(
	LOCAL_MODELS.find(({ name }) => name === 'Qwen3 4B'),
	'Qwen3 4B'
);
const provider = await detectExecutionProvider();
const required = [...pipelineModels(provider), ...(translator === 'local' ? [localModel] : [])];

const settings: ReaderSettings = {
	targetLanguage: 'es',
	translator,
	localModel: localModel.id,
	notes: NO_NOTES,
	autoTranslate: false,
	bubblesOnly: false,
	lettering: LetteringPreferences.parse({}),
	resultLifetime: 'forever',
	hoverButtons: false,
	termButton: true,
	downloadButton: true
};
const session = startInPageReader(
	settings,
	() => {},
	() => {}
);
const reader = session.reader;

function rounded(value: number): number {
	return Math.round(value);
}

function median(values: readonly number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2
		? (sorted[middle] ?? 0)
		: ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

function statusOf(element: HTMLImageElement) {
	return reader.images.find((image) => image.element === element)?.status ?? { kind: 'idle' };
}

async function until(condition: () => boolean, what: string, timeoutMs = 600_000): Promise<void> {
	const deadline = performance.now() + timeoutMs;
	while (!condition()) {
		if (performance.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
}

function failure(elements: readonly HTMLImageElement[]): string | undefined {
	for (const element of elements) {
		const current = statusOf(element);
		if (current.kind === 'failed') return `${element.alt}: ${current.error.message}`;
	}
	return undefined;
}

async function untilDone(elements: readonly HTMLImageElement[], what: string): Promise<void> {
	await until(
		() => failure(elements) !== undefined || elements.every((e) => statusOf(e).kind === 'done'),
		what
	);
	const failed = failure(elements);
	if (failed) throw new Error(failed);
}

async function showPages(pages: readonly string[], runId: string): Promise<HTMLImageElement[]> {
	const elements = pages.map((page) => {
		const element = document.createElement('img');
		element.alt = page;
		element.src = `/samples/ja/${page}.jpg?run=${runId}`;
		return element;
	});
	main.replaceChildren(...elements);
	await Promise.all(elements.map((element) => element.decode()));
	window.scrollTo(0, 0);
	return elements;
}

const times = ['requestedMs', 'startedMs', 'translatingMs', 'doneMs'] as const;
type PageTimes = Partial<Record<(typeof times)[number], number>>;

function roundedTimes(page: PageTimes): PageTimes {
	const result: PageTimes = {};
	for (const key of times) {
		const value = page[key];
		if (value !== undefined) result[key] = rounded(value);
	}
	return result;
}

function overlayDrawn(element: HTMLImageElement): boolean {
	const image = element.getBoundingClientRect();
	for (const canvas of document.querySelectorAll<HTMLCanvasElement>(
		'[data-yomi-frame="done"] canvas'
	)) {
		if (!canvas.hasAttribute('width')) continue;
		const rect = canvas.getBoundingClientRect();
		if (
			Math.abs(rect.top - image.top) < 1 &&
			Math.abs(rect.left - image.left) < 1 &&
			Math.abs(rect.width - image.width) < 1 &&
			Math.abs(rect.height - image.height) < 1
		)
			return true;
	}
	return false;
}

function timeline(elements: readonly HTMLImageElement[]) {
	const pages: PageTimes[] = elements.map(() => ({}));
	let origin = performance.now();
	const sample = () => {
		const now = performance.now() - origin;
		elements.forEach((element, index) => {
			const page = pages[index];
			const current = statusOf(element);
			if (!page) return;
			if (current.kind === 'working') {
				page.requestedMs ??= now;
				const { progress } = current;
				if (progress.kind !== 'queued') page.startedMs ??= now;
				if (progress.kind === 'stage' && progress.stage === 'translate') page.translatingMs ??= now;
			}
			if (current.kind === 'done' && page.doneMs === undefined && overlayDrawn(element))
				page.doneMs = now;
		});
	};
	const timer = setInterval(sample, 5);
	return {
		pages,
		mark(): void {
			sample();
			const shift = performance.now() - origin;
			origin += shift;
			for (const page of pages) {
				for (const key of times) {
					const value = page[key];
					if (value !== undefined) page[key] = value - shift;
				}
			}
		},
		stop(): void {
			sample();
			clearInterval(timer);
		}
	};
}

async function drain(): Promise<void> {
	reader.updateSettings({ ...settings, autoTranslate: false });
	await until(() => reader.images.every((image) => image.status.kind !== 'working'), 'idle');
}

async function measure(scenario: Scenario, round: number) {
	if (translator === 'local')
		await putSeriesContext({
			...contextFor(undefined, locateSeries(location.href)),
			savedAt: Date.now()
		});
	const runId = `${crypto.randomUUID().slice(0, 8)}-${round}`;
	const elements = await showPages(chapter, runId);
	const [first, second] = elements;
	const jumpTo = requireValue(elements[target], 'target page');
	const next = requireValue(elements[target + 1], 'next page');
	if (!first || !second) throw new Error('Missing first pages');
	const recorded = timeline(elements);
	if (scenario === 'scroll') {
		reader.updateSettings({ ...settings, autoTranslate: true });
	} else {
		reader.translateElement(first);
		reader.translateElement(second);
	}
	await until(() => {
		const current = statusOf(first);
		return current.kind === 'working' && current.progress.kind !== 'queued';
	}, 'the first page to start');
	jumpTo.scrollIntoView({ block: 'start' });
	recorded.mark();
	if (scenario === 'click') reader.translateElement(jumpTo);
	await untilDone(scenario === 'scroll' ? [jumpTo, next] : [jumpTo], 'the visible page');
	await drain();
	await until(
		() => elements.every((element) => statusOf(element).kind !== 'done' || overlayDrawn(element)),
		'aligned overlays',
		5000
	);
	recorded.stop();
	const pages = recorded.pages.map((page, index) => ({ page: index + 1, ...roundedTimes(page) }));
	const visibleMs = requireValue(recorded.pages[target]?.doneMs, 'visible page time');
	const nextMs = recorded.pages[target + 1]?.doneMs;
	main.replaceChildren();
	return {
		scenario,
		round,
		visibleMs: rounded(visibleMs),
		...(scenario === 'scroll' && {
			nextAfterVisibleMs: rounded(requireValue(nextMs, 'next page time') - visibleMs)
		}),
		finishedInOrder: pages
			.filter((page) => page.doneMs !== undefined)
			.sort((a, b) => (a.doneMs ?? 0) - (b.doneMs ?? 0))
			.map((page) => page.page),
		pages
	};
}

async function benchmark(): Promise<void> {
	for (const model of required) {
		if ((await downloadedBytes(model)) !== modelSize(model))
			throw new Error(`Missing ${model.name}. Select Prepare models first.`);
	}
	const environment = {
		translator,
		provider,
		crossOriginIsolated,
		hardwareConcurrency: navigator.hardwareConcurrency,
		userAgent: navigator.userAgent
	};
	status.textContent = 'Warming up';
	const [warmUp] = await showPages([warmUpPage], crypto.randomUUID().slice(0, 8));
	if (!warmUp) throw new Error('Missing warm-up page');
	if (translator === 'local')
		await putSeriesContext({
			...contextFor(undefined, locateSeries(location.href)),
			savedAt: Date.now()
		});
	reader.translateElement(warmUp);
	await untilDone([warmUp], 'the warm-up page');
	main.replaceChildren();

	const results: Awaited<ReturnType<typeof measure>>[] = [];
	for (let round = 0; round < rounds; round++) {
		for (const scenario of scenarios) {
			status.textContent = `Round ${round + 1} of ${rounds}: ${scenario}`;
			results.push(await measure(scenario, round));
			const summary = Object.fromEntries(
				scenarios.map((name) => {
					const rows = results.filter((row) => row.scenario === name);
					return [
						name,
						{
							visibleMs: median(rows.map((row) => row.visibleMs)),
							...(name === 'scroll' && {
								nextAfterVisibleMs: median(rows.map((row) => row.nextAfterVisibleMs ?? 0))
							})
						}
					];
				})
			);
			output.textContent = JSON.stringify({ ...environment, summary, results }, null, 2);
		}
	}
}

function start(action: () => Promise<void>, success: string): void {
	prepare.disabled = run.disabled = true;
	void action().then(
		() => (status.textContent = success),
		(error: unknown) => (status.textContent = `Failed: ${String(error)}`)
	);
}

prepare.addEventListener('click', () =>
	start(async () => {
		for (const model of required) {
			status.textContent = `Preparing ${model.name}`;
			await downloadModel(model);
		}
	}, 'Models prepared. Reload to measure.')
);
run.addEventListener('click', () => start(benchmark, 'Complete'));
prepare.disabled = run.disabled = false;
status.textContent = 'Ready';
