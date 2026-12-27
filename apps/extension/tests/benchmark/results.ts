import { z } from 'zod';
import { stages } from '../../../web/tests/translation-fixtures';

export const translators = ['chrome', 'nano', 'local'] as const;
const modes = [...translators, 'api'] as const;
export type Translator = (typeof modes)[number];
export type Work = 'text' | 'image' | 'saved';
export type State = 'cold' | 'warm' | 'saved' | 'chapter';
const duration = z.number().nonnegative();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const stats = z.object({
	stages: z.partialRecord(z.enum(stages), duration),
	visionSetupMs: duration.optional(),
	chromeSessionMs: duration,
	nanoSessionMs: duration,
	nanoPromptMs: duration,
	retries: z.int().nonnegative(),
	lengthStops: z.int().nonnegative().nullable(),
	tokens: z.int().nonnegative().nullable(),
	firstTokenMs: duration.optional(),
	downloads: z.literal(0)
});
const complete = stats.extend({
	lines: z.int().positive(),
	japanese: z.int().nonnegative(),
	source: digest,
	provenance: z.object({
		actual: z.enum(modes),
		elapsedMs: duration,
		fallback: z
			.object({
				reason: z.enum(['availability-timeout', 'unavailable', 'timeout', 'rejected', 'failed']),
				elapsedMs: duration
			})
			.optional()
	})
});
const failed = stats.extend({
	error: z.enum([
		'failed',
		'chrome-translator-unsupported',
		'chrome-translator-download',
		'nano-setup',
		'api-translator-setup',
		'local-model-missing',
		'webgpu-required',
		'image-unreadable'
	])
});

const timing = { firstMs: duration.optional(), totalMs: duration };
export const overlay = z.object({ ...timing, drawn: z.int().nonnegative() });
export const textResult = z.union([
	failed.extend(timing),
	complete.extend({ firstMs: duration, totalMs: duration })
]);
export const imageResult = z.union([
	failed,
	complete.extend({
		selected: z.enum(modes),
		saved: z.boolean(),
		page: digest,
		patches: digest
	})
]);

export function pendingImageStage({ read, translate, clean }: z.infer<typeof stats>['stages']) {
	if (read === undefined) return;
	if (translate !== undefined && clean === undefined) return 'clean';
	if (clean !== undefined && translate === undefined) return 'translate';
}

export interface Fixture {
	readonly sample: string;
	readonly image: string;
	readonly texts: string[];
	readonly source: string;
}

export interface Trial {
	readonly round: number;
	readonly selected: Translator;
	readonly work: Work;
	readonly state: State;
	readonly fixture: Fixture;
}

export function verify(trial: Trial, result: z.infer<typeof complete>) {
	const { work, fixture, selected } = trial;
	const { actual, fallback } = result.provenance;
	if (result.source !== fixture.source || result.lines !== fixture.texts.length)
		throw new Error(`Different Japanese input on ${fixture.sample}`);
	if (
		work !== 'saved' &&
		(fallback ? selected !== 'nano' || actual !== 'chrome' : actual !== selected)
	)
		throw new Error('Unexpected translator');
	const expected =
		work === 'text'
			? ['prepare', 'translate']
			: work === 'saved'
				? ['queue', 'lookup', 'image', 'clean']
				: stages;
	for (const stage of stages) {
		if (expected.includes(stage) !== (result.stages[stage] !== undefined))
			throw new Error(`Unexpected or missing ${stage} in ${work}`);
	}
}

type Value = string | number | null;
export type Row = Record<string, Value>;
export function csv(rows: Row[]): string {
	const columns = [...new Set(rows.flatMap(Object.keys))];
	const cells = rows.map((row) =>
		columns
			.map((key) => {
				const value = row[key];
				if (typeof value === 'number') return Math.round(value * 100) / 100;
				if (value && /[,"\r\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
				return value === null ? 'unavailable' : (value ?? '');
			})
			.join(',')
	);
	return [columns.join(','), ...cells, ''].join('\n');
}

export function summarize(rows: Row[]): Row[] {
	const groups = Map.groupBy(rows, ({ sample, selected, actual, fallback, work, state, error }) =>
		[sample, selected, actual, fallback, work, state, error].join('/')
	);
	const summary: Row[] = [];
	for (const group of groups.values()) {
		const first = group[0];
		if (!first) continue;
		const result: Row = { runs: group.length };
		for (const key of new Set(group.flatMap(Object.keys))) {
			if (key === 'round') continue;
			const value = first[key];
			if (typeof value === 'string') {
				result[key] = value;
				continue;
			}
			const values = group
				.map((row) => row[key])
				.filter((v) => typeof v === 'number')
				.sort((a, b) => a - b);
			if (values.length !== group.length) result[key + 'Count'] = values.length;
			if (!values.length) {
				result[key] = null;
				continue;
			}
			const middle = (values.length - 1) / 2;
			result[key] = (Number(values[Math.floor(middle)]) + Number(values[Math.ceil(middle)])) / 2;
			result[key + 'Min'] = Math.min(...values);
			result[key + 'Max'] = Math.max(...values);
		}
		summary.push(result);
	}
	return summary;
}
