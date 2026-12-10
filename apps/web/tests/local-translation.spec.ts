import { chromium, expect, test as base } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const profile = fileURLToPath(
	new URL('../node_modules/.cache/local-translation-profile', import.meta.url)
);
const benchmarkPage = `/@fs${fileURLToPath(new URL('./local-translation.html', import.meta.url))}`;

const test = base.extend({
	context: async ({ headless }, use) => {
		const context = await chromium.launchPersistentContext(profile, {
			channel: 'chromium',
			headless
		});
		try {
			await use(context);
		} finally {
			await context.close();
		}
	}
});

test('the local model translates the benchmark pages', async ({ page }, testInfo) => {
	test.setTimeout(90 * 60_000);
	const query = new URLSearchParams();
	if (process.env.ROUNDS) query.set('rounds', process.env.ROUNDS);
	if (process.env.CHAPTERS) query.set('chapters', process.env.CHAPTERS);
	// Vite can reload the page once right after it loads, when the sources changed since the last
	// run, so the run starts only after the network goes quiet.
	await page.goto(`${benchmarkPage}?${query}`, { waitUntil: 'networkidle' });
	const status = page.getByRole('status');
	await expect(status).toHaveText('Ready');
	const reloaded = page.waitForEvent('framenavigated', { timeout: 0 }).then(() => {
		throw new Error('The dev server reloaded the page. Leave the sources alone during a run.');
	});
	await page.getByRole('button', { name: 'Translate the benchmark pages' }).click();
	await Promise.race([
		expect(status).toHaveText(/^(Complete|Failed: )/, { timeout: 90 * 60_000 }),
		reloaded
	]);
	expect(await status.textContent()).toBe('Complete');

	const report = (await page.locator('pre').textContent()) ?? '';
	const reportPath = testInfo.outputPath('local-translation.json');
	await writeFile(reportPath, report);
	await testInfo.attach('local-translation.json', {
		path: reportPath,
		contentType: 'application/json'
	});
	const { failedPages, synchronousPipelines } = z
		.object({ failedPages: z.number(), synchronousPipelines: z.number() })
		.parse(JSON.parse(report));
	expect(failedPages).toBe(0);
	expect(synchronousPipelines).toBe(0);
});
