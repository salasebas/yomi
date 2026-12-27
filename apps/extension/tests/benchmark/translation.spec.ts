import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { cpus, loadavg, totalmem } from 'node:os';
import { resolve } from 'node:path';
import { z } from 'zod';
import { baseline } from '../../../web/tests/translation-fixtures';
import { inChrome, openImage, send } from './reader';
import { idleResources, measure, pageResources } from './resources';
import {
	csv,
	imageResult,
	overlay,
	pendingImageStage,
	summarize,
	textResult,
	translators,
	verify,
	type Fixture,
	type Row,
	type Translator,
	type Trial
} from './results';

const limit = z.coerce.number().int().positive().optional().parse(process.env.PAGES);
const resourcesOnly = process.env.RESOURCES === '1';
const includeApi = process.env.BENCH_API === '1';
const chapter = ['01', '02', '03', '04', '05'].map((page) => 'ppc-literacy' + page);
const samples = resourcesOnly
	? ['openmantra-tojime_no_siora-004', 'variant-tojime_no_siora-009-011-strip', ...chapter]
	: [
			...baseline.map(({ sample }) => sample),
			'marineford-color',
			'dandadan',
			'golden-wind',
			'marineford',
			'death-note',
			'dragon-ball',
			'witch-hat-atelier',
			'solo-leveling',
			'openmantra-boureisougi-017',
			'openmantra-rasetugari-039'
		].slice(0, limit);
const rounds = z.coerce
	.number()
	.int()
	.positive()
	.parse(process.env.ROUNDS ?? 6);
const availability = z.enum([
	'available',
	'unavailable',
	'downloadable',
	'downloading',
	'unsupported'
]);
const environment = z.object({
	provider: z.enum(['webgpu', 'wasm']),
	crossOriginIsolated: z.literal(true),
	cores: z.number(),
	chrome: availability,
	nano: availability,
	local: z.enum(['Qwen3-4B-q4f16_1-MLC', 'unavailable'])
});

async function prepare(control: Page) {
	const failed = await control.evaluate(async () => {
		const pair = { sourceLanguage: 'ja', targetLanguage: 'es' };
		const downloads = await Promise.allSettled([
			(async () => {
				if (
					typeof Translator !== 'undefined' &&
					['downloadable', 'downloading'].includes(await Translator.availability(pair))
				)
					(await Translator.create(pair)).destroy();
			})(),
			(async () => {
				if (
					typeof LanguageModel !== 'undefined' &&
					['downloadable', 'downloading'].includes(await LanguageModel.availability())
				)
					(await LanguageModel.create()).destroy();
			})()
		]);
		return ['chrome', 'nano'].filter((_, index) => downloads[index]?.status === 'rejected');
	});
	if (failed.length) console.warn('Built-in model setup failed', failed);
	const setup = environment.parse(await send(control, { kind: 'prepare' }));
	if (!includeApi) return { ...setup, api: null };
	const connection = await send(control, { kind: 'provider' });
	if (!connection)
		throw new Error('Configure a provider in the benchmark profile before using BENCH_API');
	const api = z.object({ provider: z.string(), model: z.string() }).parse(connection);
	return { ...setup, api };
}

async function readFixtures(control: Page): Promise<Fixture[]> {
	const fixtures: Fixture[] = [];
	for (const sample of samples) {
		const bytes = await readFile(resolve('../web/public/samples/ja', sample + '.jpg'));
		const image = 'data:image/jpeg;base64,' + bytes.toString('base64');
		const texts = z.array(z.string().min(1)).parse(await send(control, { kind: 'read', image }));
		if (!texts.length) throw new Error(`No dialogue found on ${sample}`);
		const source = createHash('sha256').update(JSON.stringify(texts)).digest('hex');
		fixtures.push({ sample, image, texts, source });
	}
	return fixtures;
}

async function trialResult(
	control: Page,
	reader: Page,
	session: CDPSession,
	trial: Trial,
	saved: Map<Fixture, string>
) {
	const { fixture, selected, work, round, state } = trial;
	const continueChapter = state === 'chapter' && fixture.sample !== chapter[0];
	expect(
		await send(control, {
			kind: 'begin',
			clearPages: work !== 'saved' && (state === 'cold' || fixture.sample === samples[0]),
			continueChapter
		})
	).toBe(true);
	const run =
		work === 'text'
			? () => send(control, { kind: 'text', translator: selected, texts: fixture.texts })
			: await openImage(reader, fixture.image, continueChapter);
	const { result, ...resources } = await measure(session, run);
	const readImage = async () => imageResult.parse(await send(control, { kind: 'image' }));
	const metrics = work === 'text' ? textResult.parse(result) : await readImage();
	const timing = 'totalMs' in metrics ? metrics : overlay.parse(result);
	const row: Row = {
		round,
		sample: fixture.sample,
		work,
		state,
		selected: work === 'saved' ? 'shared' : selected,
		...resources,
		totalMs: timing.totalMs,
		retries: metrics.retries,
		chromeSessionMs: metrics.chromeSessionMs,
		nanoSessionMs: metrics.nanoSessionMs,
		nanoPromptMs: metrics.nanoPromptMs
	};
	if (work !== 'saved' && selected !== 'chrome') {
		row.lengthStops = metrics.lengthStops;
		row.tokens = metrics.tokens;
	}
	if (timing.firstMs !== undefined) row.firstMs = timing.firstMs;
	if (metrics.firstTokenMs !== undefined) row.firstTokenMs = metrics.firstTokenMs;
	if (metrics.visionSetupMs !== undefined) row.visionSetupMs = metrics.visionSetupMs;
	for (const [stage, ms] of Object.entries(metrics.stages)) row[stage + 'Ms'] = ms;
	if ('error' in metrics) {
		const pending = pendingImageStage(metrics.stages);
		if (pending)
			await expect
				.poll(async () => (await readImage()).stages[pending], { timeout: 300_000 })
				.toBeDefined();
		return { ...row, error: metrics.error };
	}
	verify(trial, metrics);
	if (timing.firstMs === undefined || timing.firstMs > timing.totalMs)
		throw new Error('Missing or late first output');
	if ('saved' in metrics) {
		if (
			metrics.saved !== (work === 'saved') ||
			metrics.selected !== selected ||
			!('drawn' in timing) ||
			timing.drawn !== metrics.lines
		)
			throw new Error('Unexpected cache hit, translator selection or overlay');
		const signature = metrics.page + metrics.patches;
		if (work === 'saved' && signature !== saved.get(fixture))
			throw new Error('Saved page, provenance or patches changed');
		if (state === 'warm') saved.set(fixture, signature);
	}
	row.lines = metrics.lines;
	row.japanese = metrics.japanese;
	if (work !== 'saved') {
		const { actual, fallback, elapsedMs } = metrics.provenance;
		row.actual = actual;
		row.responseMs = elapsedMs;
		if (fallback) {
			row.fallback = fallback.reason;
			row.fallbackMs = fallback.elapsedMs;
		}
	}
	return row;
}

test('compare translators in the MV3 reader', async () => {
	test.setTimeout(4 * 60 * 60_000);
	const { setup, fixtures, version } = await inChrome(async (control, _session, version) => {
		const setup = await prepare(control);
		console.info('Models ready', setup);
		return { setup, version, fixtures: await readFixtures(control) };
	});
	const anchor = fixtures[0];
	if (!anchor) throw new Error('No images');
	const available: Translator[] = translators.filter((selected) =>
		selected === 'local' ? setup.local !== 'unavailable' : setup[selected] === 'available'
	);
	if (setup.api) available.push('api');
	const rows: Row[] = [];
	const save = (name: string, content: string) => writeFile(test.info().outputPath(name), content);
	await save(
		'environment.json',
		JSON.stringify(
			{
				...setup,
				browser: version,
				cpu: cpus()[0]?.model,
				ram: totalmem(),
				load: loadavg(),
				rounds,
				target: 'es',
				fixtures: fixtures.map(({ sample, source, texts, image }) => ({
					sample,
					imageSha256: createHash('sha256')
						.update(image.slice(image.indexOf(',') + 1), 'base64')
						.digest('hex'),
					source,
					lines: texts.length
				}))
			},
			null,
			2
		)
	);
	expect(available.length).toBeGreaterThan(0);
	for (let round = 1; round <= rounds; round++) {
		const offset = (round - 1) % available.length;
		const order = [...available.slice(offset), ...available.slice(0, offset)];
		const workloads: ('text' | 'image')[] = resourcesOnly
			? ['image']
			: round % 2
				? ['image', 'text']
				: ['text', 'image'];
		for (const work of workloads) {
			for (const selected of order) {
				await inChrome(async (control, session, browser) => {
					expect(browser).toBe(version);
					await control.evaluate(
						({ translator, localModel }) =>
							chrome.storage.local.set({
								settings: { translator, localModel, targetLanguage: 'es', onboarded: true }
							}),
						{ translator: selected, localModel: setup.local }
					);
					const reader = await control.context().newPage();
					const saved = new Map<Fixture, string>();
					const idle = resourcesOnly ? await idleResources(control, session) : undefined;
					if (idle) rows.push({ round, selected, state: 'idle', work, ...idle });
					const run = async (trial: Trial) => {
						const row: Row = await trialResult(control, reader, session, trial, saved);
						if (idle) {
							const keepOpen = trial.state === 'chapter' && trial.fixture.sample !== chapter.at(-1);
							Object.assign(
								row,
								await pageResources(control, reader, session, idle.endMiB, keepOpen)
							);
						}
						rows.push(row);
						console.info(
							round,
							selected,
							trial.work,
							trial.state,
							trial.fixture.sample,
							row.error ?? row.actual ?? 'saved',
							Math.round(Number(row.totalMs))
						);
						await save('runs.csv', csv(rows));
					};
					await run({ round, selected, work, state: 'cold', fixture: anchor });
					for (const fixture of fixtures)
						await run({
							round,
							selected,
							work,
							state: chapter.includes(fixture.sample) ? 'chapter' : 'warm',
							fixture
						});
					if (work === 'image' && selected === available[0])
						for (const fixture of saved.keys())
							await run({ round, selected, work: 'saved', state: 'saved', fixture });
				});
			}
		}
		await save('summary.csv', csv(summarize(rows)));
	}
	expect(rows.filter((row) => row.error || row.deviceLosses)).toHaveLength(0);
});
