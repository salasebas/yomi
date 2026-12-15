import { chromium, expect, test as base } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const profile = fileURLToPath(
	new URL('../node_modules/.cache/page-scheduling-profile', import.meta.url)
);
const benchmarkPage = `/@fs${fileURLToPath(new URL('./page-scheduling.html', import.meta.url))}`;
const translator = process.env.TRANSLATOR ?? 'chrome';

const test = base.extend({
	context: async ({ headless }, use) => {
		const context = await chromium.launchPersistentContext(profile, {
			channel: 'chromium',
			headless,
			viewport: { width: 1280, height: 800 }
		});
		// Chrome for Testing cannot download a language pack. The stand-in takes the time Chrome's
		// translator took in the translation benchmark: 148 ms for the session, 8 ms per bubble.
		await context.addInitScript(() => {
			const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
			class StandInTranslator {
				static availability() {
					return Promise.resolve('available');
				}
				static async create() {
					await wait(148);
					return new StandInTranslator();
				}
				async translate(text: string) {
					await wait(8);
					return text;
				}
				destroy() {}
			}
			Object.defineProperty(globalThis, 'Translator', {
				value: StandInTranslator,
				configurable: true
			});
		});
		try {
			await use(context);
		} finally {
			await context.close();
		}
	}
});

test(`the visible page translates first with the ${translator} translator`, async ({
	page
}, testInfo) => {
	test.setTimeout(120 * 60_000);
	const query = new URLSearchParams({ translator });
	if (process.env.ROUNDS) query.set('rounds', process.env.ROUNDS);
	// Vite can reload the page once right after it loads, when the sources changed since the last
	// run, so the run starts only after the network goes quiet.
	await page.goto(`${benchmarkPage}?${query}`, { waitUntil: 'networkidle' });
	const status = page.locator('header').getByRole('status');
	await expect(status).toHaveText('Ready', { timeout: 60_000 });
	await page.getByRole('button', { name: 'Prepare models' }).click();
	await expect(status).toHaveText(/^(Models prepared|Failed: )/, { timeout: 60 * 60_000 });
	expect(await status.textContent()).toBe('Models prepared. Reload to measure.');
	await page.reload({ waitUntil: 'networkidle' });
	await expect(status).toHaveText('Ready');

	const reloaded = page.waitForEvent('framenavigated', { timeout: 0 }).then(() => {
		throw new Error('The dev server reloaded the page. Leave the sources alone during a run.');
	});
	await page.getByRole('button', { name: 'Measure' }).click();
	await Promise.race([
		expect(status).toHaveText(/^(Complete|Failed: )/, { timeout: 120 * 60_000 }),
		reloaded
	]);
	const report = (await page.locator('pre').textContent()) ?? '';
	const reportPath = testInfo.outputPath(`page-scheduling-${translator}.json`);
	await writeFile(reportPath, report);
	await testInfo.attach(`page-scheduling-${translator}.json`, {
		path: reportPath,
		contentType: 'application/json'
	});
	expect(await status.textContent()).toBe('Complete');
	const { results } = z
		.object({
			results: z.array(
				z.object({ scenario: z.enum(['scroll', 'click']), finishedInOrder: z.array(z.number()) })
			)
		})
		.parse(JSON.parse(report));
	const expectedOrder = { scroll: [1, 5, 6, 4], click: [1, 5, 2] };
	for (const { scenario, finishedInOrder } of results) {
		expect(finishedInOrder, scenario).toEqual(expectedOrder[scenario]);
	}
});
