import { chromium, expect, test as base } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const profile = fileURLToPath(
	new URL('../node_modules/.cache/ocr-quality-profile', import.meta.url)
);
const qualityPage = `/@fs${fileURLToPath(new URL('./ocr-quality.html', import.meta.url))}`;

/** Edits per reference character that the WASM path may reach before the check fails. */
const MAX_CHARACTER_ERROR_RATE = 0.045;

const report = z.object({
	provider: z.literal('wasm'),
	crossOriginIsolated: z.literal(true),
	readMs: z.number(),
	referenceCharacters: z.number().positive(),
	edits: z.number(),
	characterErrorRate: z.number(),
	bubblesOnlyRegionKinds: z.array(z.enum(['bubble', 'free'])),
	pages: z.array(z.object({ id: z.string(), readMs: z.number(), sources: z.array(z.string()) }))
});

const test = base.extend({
	context: async ({ headless, baseURL }, use) => {
		const context = await chromium.launchPersistentContext(profile, {
			channel: 'chromium',
			headless
		});
		// ONNX Runtime runs WASM on several threads only where SharedArrayBuffer exists, which needs
		// cross-origin isolation. The extension's manifest sets these headers; the dev server does not.
		await context.route(`${baseURL}/**`, async (route) => {
			const response = await route.fetch();
			await route.fulfill({
				response,
				headers: {
					...response.headers(),
					'cross-origin-opener-policy': 'same-origin',
					'cross-origin-embedder-policy': 'require-corp'
				}
			});
		});
		// CI runners have no GPU, so every run reads on the WASM path, which runs on every device.
		await context.addInitScript(() =>
			Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined })
		);
		try {
			await use(context);
		} finally {
			await context.close();
		}
	}
});

test('manga-ocr reads the playground samples as their reference text', async ({
	page
}, testInfo) => {
	test.setTimeout(40 * 60_000);
	await page.goto(qualityPage);
	const status = page.getByRole('status');
	await expect(status).toHaveText('Ready');
	await page.getByRole('button', { name: 'Read every sample' }).click();
	await expect(status).toHaveText('Complete', { timeout: 40 * 60_000 });

	const output = await page.locator('pre').textContent();
	const reportPath = testInfo.outputPath('ocr-quality.json');
	await writeFile(reportPath, output ?? '');
	await testInfo.attach('ocr-quality.json', { path: reportPath, contentType: 'application/json' });
	const result = report.parse(JSON.parse(output ?? ''));
	expect(result.bubblesOnlyRegionKinds).toEqual(Array.from({ length: 9 }, () => 'bubble'));
	expect(result.characterErrorRate).toBeLessThanOrEqual(MAX_CHARACTER_ERROR_RATE);
});
