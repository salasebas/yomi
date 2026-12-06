import { chromium, expect, test as base } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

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
	if (process.env.LOCAL_MODEL) query.set('model', process.env.LOCAL_MODEL);
	if (process.env.ROUNDS) query.set('rounds', process.env.ROUNDS);
	await page.goto(`${benchmarkPage}?${query}`);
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

	const reportPath = testInfo.outputPath('local-translation.json');
	await writeFile(reportPath, (await page.locator('pre').textContent()) ?? '');
	await testInfo.attach('local-translation.json', {
		path: reportPath,
		contentType: 'application/json'
	});
});
