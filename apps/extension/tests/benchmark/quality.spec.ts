import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import reference from '../../../web/src/playground/openmantra-text.json' with { type: 'json' };
import { inChrome, send } from './reader';
import { textResult, translators } from './results';

const pages = ['balloon_dream/008', 'balloon_dream/009', 'boureisougi/017'] as const;
const targets = ['en', 'es'] as const;
const dialogue = z.array(z.string().min(1)).min(1);

async function readSources(control: Page) {
	const sources = [];
	for (const page of pages) {
		const file = 'openmantra-' + page.replace('/', '-') + '.jpg';
		const bytes = await readFile('../web/public/samples/ja/' + file);
		const image = 'data:image/jpeg;base64,' + bytes.toString('base64');
		const fixed = reference[page].map(({ ja }) => ja);
		const ocr = dialogue.parse(await send(control, { kind: 'read', image }));
		sources.push({ page, file, fixed, ocr });
		if (page === 'balloon_dream/008') {
			const crop = await control.evaluate(async (url) => {
				const scene = new Image();
				scene.src = url;
				await scene.decode();
				const canvas = document.createElement('canvas');
				canvas.width = 136;
				canvas.height = 182;
				const context = canvas.getContext('2d');
				if (!context) throw new Error('Missing canvas context');
				context.drawImage(scene, -165, -811);
				return canvas.toDataURL('image/jpeg', 0.95);
			}, image);
			await writeFile(
				test.info().outputPath('crop.jpg'),
				Buffer.from(crop.slice(crop.indexOf(',') + 1), 'base64')
			);
			sources.push({
				page: page + '/crop',
				file: 'crop.jpg',
				fixed: fixed.slice(11, 12),
				ocr: dialogue.parse(await send(control, { kind: 'read', image: crop }))
			});
		}
	}
	return sources;
}

test('prepare blind dialogue reviews for English and Spanish', async () => {
	test.setTimeout(30 * 60_000);
	await inChrome(async (control, _session, browser) => {
		for (const targetLanguage of targets) {
			await control.evaluate(async (targetLanguage) => {
				(await Translator.create({ sourceLanguage: 'ja', targetLanguage })).destroy();
			}, targetLanguage);
		}
		await control.evaluate(async () => (await LanguageModel.create()).destroy());
		const setup = await send(control, { kind: 'prepare' });
		expect(setup).toMatchObject({ provider: 'webgpu', chrome: 'available', nano: 'available' });
		const sources = await readSources(control);
		const answers = [];
		for (const { page, fixed, ocr } of sources) {
			for (const [input, texts] of Object.entries({ fixed, ocr })) {
				for (const target of targets) {
					for (const translator of translators) {
						expect(await send(control, { kind: 'begin', clearPages: true })).toBe(true);
						const reply = await send(control, { kind: 'text', translator, texts, target });
						const result = textResult.parse(reply);
						if ('error' in result)
							throw new Error([page, input, target, translator, result.error].join(' '));
						const { translations } = z
							.object({ translations: dialogue.length(texts.length) })
							.parse(reply);
						const { actual, fallback } = result.provenance;
						expect(actual).toBe(fallback ? 'chrome' : translator);
						if (fallback) expect(translator).toBe('nano');
						answers.push({
							order: randomUUID(),
							item: { page, input, target, translations },
							key: { translator, actual, fallback: fallback?.reason }
						});
						console.info(page, input, target, translator, actual);
					}
				}
			}
		}
		answers.sort((a, b) => a.order.localeCompare(b.order));
		const save = (name: string, data: unknown) =>
			writeFile(test.info().outputPath(name), JSON.stringify(data, null, 2));
		await save('review.json', { sources, items: answers.map(({ item }, id) => ({ id, ...item })) });
		await save('key.json', { browser, answers: answers.map(({ key }, id) => ({ id, ...key })) });
	});
});
