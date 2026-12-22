import { expect, test, type Page } from '@playwright/test';

test.use({ channel: 'chromium' });

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		class StandInWorker {
			onmessage?: (event: unknown) => void;
			postMessage(request: { readonly kind: string; readonly jobId?: string }) {
				if (request.kind !== 'run') return;
				window.addEventListener('test:update', (event) => {
					if (!(event instanceof CustomEvent)) return;
					const data = { kind: 'job', jobId: request.jobId, update: event.detail };
					this.onmessage?.({ data, ports: [] });
				});
			}
			terminate() {}
		}
		Object.defineProperty(window, 'Worker', { value: StandInWorker });
	});
	await page.goto('/playground', { waitUntil: 'networkidle' });
});

function report(page: Page, update: object): Promise<boolean> {
	return page.evaluate(
		(detail) => window.dispatchEvent(new CustomEvent('test:update', { detail })),
		update
	);
}

test('Alt+Shift+O and Shift hide a translation, even while it is still arriving', async ({
	page
}) => {
	const box = { x1: 100, y1: 100, x2: 300, y2: 300 };
	const region = { kind: 'free', texts: [box], source: '\u732b', translation: 'A cat' };
	const size = { width: 1000, height: 1400 };
	const translation = page.locator('[data-yomi-frame] canvas');

	await page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true }).hover();
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	await expect(page.locator('[data-yomi-frame="working"]')).toBeAttached();
	await report(page, { kind: 'bubble', bubble: { index: 0, ...size, region, patches: [] } });
	await expect(translation).toHaveCount(1);

	await page.keyboard.press('Alt+Shift+KeyO');
	await expect(translation).toHaveCount(0);
	await report(page, {
		kind: 'done',
		result: { page: { ...size, regions: [region] }, patches: [] }
	});
	await expect(page.locator('[data-yomi-frame="done"]')).toBeAttached();
	await expect(translation).toHaveCount(0);
	await page.keyboard.press('Alt+Shift+KeyO');
	await expect(translation).toHaveCount(1);

	await page.keyboard.down('Shift');
	await expect(translation).toHaveCount(0);
	await page.keyboard.up('Shift');
	await expect(translation).toHaveCount(1);
});

test('Translate this page tries again the images that failed', async ({ page }) => {
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await image.hover();
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	await report(page, { kind: 'failed', error: { code: 'failed', message: 'Not set up' } });
	const failed = page.locator('[data-yomi-frame="failed"]');
	await expect(failed).toHaveCount(1);
	await page.getByRole('button', { name: 'Translate this page' }).click();
	await image.scrollIntoViewIfNeeded();
	await expect(failed).toHaveCount(0);
	await expect(page.locator('[data-yomi-frame="working"]')).toHaveCount(1);
});
