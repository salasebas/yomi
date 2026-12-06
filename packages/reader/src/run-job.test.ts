import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import type { ChromeTranslatorAvailability } from '@yomi/engine';
import type { JobProgress, TranslateJob } from './job';
import { JobRunner } from './run-job';

const fetched: string[] = [];
const hungFetches: ((error: Error) => void)[] = [];
const realFetch = globalThis.fetch;

beforeEach(() => {
	Object.assign(globalThis, {
		caches: {
			async open() {
				return { match: async () => undefined, put: async () => {}, delete: async () => false };
			}
		}
	});
	globalThis.fetch = Object.assign(
		(input: string | URL | Request) => {
			fetched.push(String(input));
			return new Promise<Response>((_, reject) => hungFetches.push(reject));
		},
		{ preconnect: realFetch.preconnect }
	);
});

afterEach(async () => {
	for (const reject of hungFetches.splice(0)) reject(new Error('The test ended'));
	await new Promise((resolve) => setTimeout(resolve, 10));
	globalThis.fetch = realFetch;
	fetched.length = 0;
});

function runner(availability: ChromeTranslatorAvailability): JobRunner {
	return new JobRunner({
		chromeTranslator: {
			availability: async () => availability,
			translate: async (texts) => texts.map(() => '')
		}
	});
}

function job(page: number): TranslateJob {
	return {
		imageUrl: `https://comics.example/${page}.jpg`,
		pageUrl: 'https://comics.example/chapter-1',
		sourceLanguage: 'ja',
		targetLanguage: 'en',
		translator: 'chrome',
		localModel: '',
		force: false
	};
}

async function until(condition: () => boolean): Promise<void> {
	for (let attempt = 0; attempt < 100 && !condition(); attempt++) {
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
}

const isDownload = (progress: JobProgress) => progress.kind === 'download';

test('a job queued behind another reports the download both wait on', async () => {
	const jobs = runner('available');
	const first: JobProgress[] = [];
	const second: JobProgress[] = [];
	jobs.run(job(1), (progress) => first.push(progress)).catch(() => undefined);
	jobs.run(job(2), (progress) => second.push(progress)).catch(() => undefined);

	await until(() => first.some(isDownload) && second.some(isDownload));

	expect(first.some(isDownload)).toBe(true);
	expect(second.some(isDownload)).toBe(true);
});

test('a job whose translator cannot run fails before downloading any model', async () => {
	const progress: JobProgress[] = [];
	const failed = runner('downloadable').run(job(1), (step) => progress.push(step));

	const outcome = await Promise.race([
		failed.then(
			() => 'translated',
			(error: unknown) => error
		),
		until(() => fetched.length > 0).then(() => 'downloading')
	]);

	expect(outcome).toMatchObject({ code: 'chrome-translator-download' });
	expect(fetched).toEqual([]);
	expect(progress).toEqual([]);
});
