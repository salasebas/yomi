import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import * as engine from '@yomi/engine';
import type { JobReport, TranslateJob } from './job';
import { JobRunner } from './run-job';

afterEach(() => {
	mock.restore();
	Reflect.deleteProperty(globalThis, 'createImageBitmap');
	Reflect.deleteProperty(globalThis, 'OffscreenCanvas');
});

test('a saved region arrives with its patch while the next region waits for a download', async () => {
	const job: TranslateJob = {
		imageUrl: 'data:image/png;base64,AA==',
		pageUrl: 'https://reader.test/chapter',
		pageTitle: 'Chapter',
		cache: 'read',
		resultLifetime: 'forever',
		bubblesOnly: false,
		targetLanguage: 'en',
		translator: 'api',
		localModel: '',
		notes: engine.NO_NOTES
	};
	const size = { width: 2, height: 1 };
	const boxes = [0, 1].map((x) => ({ x1: x, x2: x + 1, y1: 0, y2: 1 }));
	const regions: engine.PageRegion[] = boxes.map((box, index) => ({
		kind: 'free',
		texts: [box],
		source: 'はい',
		translation: index ? 'Sure' : 'Yes'
	}));
	spyOn(engine, 'getCachedPage').mockResolvedValue({
		...size,
		regions,
		imageKey: await engine.imageKey(job.imageUrl),
		target: 'en',
		pageUrl: job.pageUrl,
		pageTitle: job.pageTitle,
		bubblesOnly: false,
		savedAt: Date.now()
	});
	const png = mock(async () => new Blob(['patch']));
	Object.assign(globalThis, {
		createImageBitmap: async () => ({ ...size, close() {} }),
		OffscreenCanvas: class {
			getContext() {
				return { putImageData() {} };
			}
			convertToBlob = png;
		}
	});
	const patches: engine.Patch[] = boxes.map((box) => ({
		box,
		pixels: { width: 1, height: 1, data: new Uint8ClampedArray(4), colorSpace: 'srgb' }
	}));
	const reports: JobReport[] = [];
	spyOn(engine, 'cleanPage').mockImplementation(async ({ onEvent, onRegion }) => {
		onEvent({ kind: 'download', progress: { loaded: 1, total: 1 } });
		onRegion?.(0, patches.slice(0, 1));
		onEvent({ kind: 'download', progress: { loaded: 0, total: 2 } });
		await Bun.sleep(0);
		expect(reports.filter((r) => r.kind === 'bubble').map((r) => r.bubble)).toEqual([
			{ ...size, index: 0, region: regions[0], patches: [{ box: boxes[0], png: btoa('patch') }] }
		]);
		onEvent({ kind: 'download', progress: { loaded: 2, total: 2 } });
		onRegion?.(1, patches.slice(1));
		return patches;
	});
	const result = await new JobRunner({}).run(job, (report) => reports.push(report), {
		incognito: false
	});
	expect(result.fromCache).toBe(true);
	expect(reports.filter((r) => r.kind === 'progress' && r.progress.kind === 'download')).toEqual([
		{ kind: 'progress', progress: { kind: 'download', progress: { loaded: 0, total: 2 } } }
	]);
	expect(result.patches).toEqual(
		reports.filter((r) => r.kind === 'bubble').flatMap((r) => r.bubble.patches)
	);
	expect(png).toHaveBeenCalledTimes(2);
});

test('Chrome previews only the first region after restoring terms and retrying lost markers', async () => {
	class Runner extends JobRunner {
		prepare() {
			return this.prepareTranslator(
				{
					pageUrl: 'https://reader.test/chapter',
					translator: 'chrome',
					targetLanguage: 'en',
					localModel: '',
					notes: engine.NO_NOTES
				},
				() => {},
				{ incognito: false },
				() => {}
			);
		}
	}
	spyOn(engine, 'listGlossaryTerms').mockResolvedValue([
		engine.GlossaryTerm.parse({ source: '相川', target: 'Aikawa' })
	]);
	const preview = mock();
	const runner = new Runner({
		chromeTranslator: {
			availability: async () => 'available',
			translate: async (texts) => {
				expect(preview).not.toHaveBeenCalled();
				if (texts.length === 1) {
					expect(texts).toEqual(['相川さん?']);
					return ['Aikawa-san?'];
				}
				expect(texts).toEqual(['{1}さん?', 'はい', '{1}さん!']);
				return ['Who?', 'Yes', '{1}!'];
			}
		}
	});
	const translate = await runner.prepare();
	expect(await translate(['相川さん?', 'はい', '相川さん!'], preview)).toEqual([
		'Aikawa-san?',
		'Yes',
		'Aikawa!'
	]);
	expect(preview.mock.calls).toEqual([[0, 'Aikawa-san?']]);
});
