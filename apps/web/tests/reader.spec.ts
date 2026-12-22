import { expect, test } from '@playwright/test';

test.use({ channel: 'chromium' });

test('Alt+Shift+O hides a translation that is still arriving, and keeps it hidden when it ends', async ({
	page
}) => {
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
	const report = (update: object) =>
		page.evaluate(
			(detail) => window.dispatchEvent(new CustomEvent('test:update', { detail })),
			update
		);
	const box = { x1: 100, y1: 100, x2: 300, y2: 300 };
	const region = { kind: 'free', texts: [box], source: '\u732b', translation: 'A cat' };
	const size = { width: 1000, height: 1400 };
	const translation = page.locator('[data-yomi-frame] canvas');

	await page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true }).hover();
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	await expect(page.locator('[data-yomi-frame="working"]')).toBeAttached();
	await report({ kind: 'bubble', bubble: { index: 0, ...size, region, patches: [] } });
	await expect(translation).toHaveCount(1);

	await page.keyboard.press('Alt+Shift+KeyO');
	await expect(translation).toHaveCount(0);
	await report({ kind: 'done', result: { page: { ...size, regions: [region] }, patches: [] } });
	await expect(page.locator('[data-yomi-frame="done"]')).toBeAttached();
	await expect(translation).toHaveCount(0);
	await page.keyboard.press('Alt+Shift+KeyO');
	await expect(translation).toHaveCount(1);
});
