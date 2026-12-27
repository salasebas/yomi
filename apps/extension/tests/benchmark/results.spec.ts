import { expect, test } from '@playwright/test';
import {
	csv,
	imageResult,
	pendingImageStage,
	summarize,
	textResult,
	verify,
	type Trial
} from './results';

const fixture = { sample: 'manga', image: '', texts: ['こんにちは'], source: 'a'.repeat(64) };
const stats = {
	downloads: 0 as const,
	stages: {},
	retries: 0,
	lengthStops: 0,
	tokens: 0,
	chromeSessionMs: 0,
	nanoSessionMs: 0,
	nanoPromptMs: 0
};

test('Nano fallback, failures and cold calls stay out of the warm Nano median', () => {
	const warm = { sample: 'manga', work: 'image', state: 'warm', selected: 'nano', actual: 'nano' };
	const rows = summarize([
		...[100, 900, 250, 110].map((totalMs) => ({ ...warm, totalMs })),
		{ ...warm, state: 'cold', totalMs: 1700 },
		{ ...warm, actual: 'chrome', fallback: 'rejected', totalMs: 4000 },
		{ ...warm, error: 'failed', totalMs: 1 },
		{ ...warm, work: 'text', totalMs: 10 }
	]);
	expect(rows).toHaveLength(5);
	expect(rows).toContainEqual({ ...warm, runs: 4, totalMs: 180, totalMsMin: 100, totalMsMax: 900 });
});

test('a saved page must reuse identical Japanese input and skip the translator', () => {
	const trial: Trial = { round: 1, work: 'saved', state: 'saved', selected: 'chrome', fixture };
	const saved = {
		...stats,
		lines: 1,
		japanese: 0,
		source: fixture.source,
		provenance: { actual: 'chrome' as const, elapsedMs: 100 },
		stages: { queue: 1, lookup: 1, image: 2, clean: 80 }
	};
	verify(trial, saved);
	expect(() => verify(trial, { ...saved, source: 'b'.repeat(64) })).toThrow('Japanese input');
	expect(() => verify(trial, { ...saved, stages: { ...saved.stages, translate: 1 } })).toThrow(
		'translate'
	);
});

test('only a recorded fallback can credit Chrome with a Nano request', () => {
	const trial: Trial = { round: 1, work: 'text', state: 'warm', selected: 'nano', fixture };
	const result = textResult.parse({
		...stats,
		lines: 1,
		japanese: 0,
		source: fixture.source,
		provenance: {
			actual: 'chrome',
			elapsedMs: 40,
			fallback: { reason: 'rejected', elapsedMs: 100 }
		},
		stages: { prepare: 1, translate: 140 },
		firstMs: 141,
		totalMs: 141
	});
	if ('error' in result) throw new Error('Expected a completed request');
	verify(trial, result);
	expect(() =>
		verify(trial, { ...result, provenance: { actual: 'chrome', elapsedMs: 40 } })
	).toThrow('translator');
	expect(() => verify({ ...trial, selected: 'local' }, result)).toThrow('translator');
});

test('errors carry a known code and no raw error, input, or key', () => {
	const error = {
		...stats,
		stages: { read: 95, translate: 3000 },
		error: 'failed',
		retries: 1,
		lengthStops: 2
	};
	expect(
		imageResult.parse({ ...error, message: 'private', key: 'private', texts: ['private'] })
	).toEqual(error);
	expect(imageResult.safeParse({ ...error, error: 'private' }).success).toBe(false);
	expect(imageResult.safeParse({ ...error, downloads: 1 }).success).toBe(false);
});

test('a failed image must drain parallel work before the next measurement', () => {
	expect(pendingImageStage({ read: 90, translate: 0 })).toBe('clean');
	expect(pendingImageStage({ read: 90, clean: 10 })).toBe('translate');
	expect(pendingImageStage({ read: 90, clean: 10, translate: 20 })).toBeUndefined();
	expect(pendingImageStage({ read: 90 })).toBeUndefined();
	expect(pendingImageStage({ prepare: 2, translate: 100 })).toBeUndefined();
	expect(pendingImageStage({ lookup: 1, image: 2, clean: 90 })).toBeUndefined();
});

test('only failures that showed partial text contribute to time to first output', () => {
	const failure = {
		sample: 'manga',
		work: 'image',
		state: 'warm',
		selected: 'local',
		error: 'failed'
	};
	const [summary] = summarize([
		{ ...failure, totalMs: 2000 },
		{ ...failure, totalMs: 3000, firstMs: 400 },
		{ ...failure, totalMs: 4000, firstMs: 600 }
	]);
	expect(summary).toMatchObject({
		runs: 3,
		firstMsCount: 2,
		firstMs: 500,
		firstMsMin: 400,
		firstMsMax: 600,
		totalMs: 3000
	});
});

test('missing GPU samples never turn into zero allocations or losses', () => {
	const idle = { state: 'idle', gpuBufferPeakMiB: null, deviceLosses: null };
	const [summary] = summarize([idle, { ...idle, deviceLosses: 0 }, { ...idle, deviceLosses: 2 }]);
	expect(summary).toMatchObject({
		gpuBufferPeakMiB: null,
		gpuBufferPeakMiBCount: 0,
		deviceLossesCount: 2,
		deviceLosses: 1,
		deviceLossesMin: 0,
		deviceLossesMax: 2
	});
	expect(csv([idle])).toContain('idle,unavailable,unavailable');
});

test('an API call needs API provenance and cannot include a model download', () => {
	const trial: Trial = { round: 1, work: 'text', state: 'warm', selected: 'api', fixture };
	const reply = {
		...stats,
		tokens: null,
		lengthStops: null,
		lines: 1,
		japanese: 0,
		source: fixture.source,
		provenance: { actual: 'api', provider: 'ollama', elapsedMs: 40 },
		stages: { prepare: 1, translate: 40 },
		firstMs: 41,
		totalMs: 41
	};
	const parsed = textResult.parse(reply);
	if ('error' in parsed) throw new Error('Expected an API translation');
	verify(trial, parsed);
	const { tokens, lengthStops } = parsed;
	expect(summarize([{ selected: 'api', tokens, lengthStops }])[0]).toMatchObject({
		tokens: null,
		tokensCount: 0,
		lengthStops: null,
		lengthStopsCount: 0
	});
	expect(() => verify({ ...trial, selected: 'chrome' }, parsed)).toThrow('translator');
	expect(textResult.safeParse({ ...reply, downloads: 1 }).success).toBe(false);
});
