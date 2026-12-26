import type { JobProgress, JobUpdate } from '@yomi/reader/job';
import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ channel: 'chromium' });

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		class StandInWorker {
			onmessage?: (event: unknown) => void;
			postMessage(request: { readonly kind: string; readonly jobId?: string }) {
				if (request.kind === 'compose') {
					window.dispatchEvent(new CustomEvent('test:compose', { detail: request }));
				}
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

const freshChrome = {
	fromCache: false,
	selected: 'chrome',
	provenance: { actual: 'chrome', elapsedMs: 25 }
} as const;

function report(page: Page, update: JobUpdate): Promise<boolean> {
	return page.evaluate(
		(detail) => window.dispatchEvent(new CustomEvent('test:update', { detail })),
		update
	);
}

test('Alt+Shift+O and Shift hide a translation, even while it is still arriving', async ({
	page
}) => {
	const box = { x1: 100, y1: 100, x2: 300, y2: 300 };
	const region = { kind: 'free' as const, texts: [box], source: '\u732b', translation: 'A cat' };
	const size = { width: 1000, height: 1400 };
	const translation = page.locator('[data-yomi-frame] canvas');

	await hoverBelowStickyBars(page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true }));
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	await expect(page.locator('[data-yomi-frame="working"]')).toBeAttached();
	await report(page, { kind: 'bubble', bubble: { index: 0, ...size, region, patches: [] } });
	await expect(translation).toHaveCount(1);

	await page.keyboard.press('Alt+Shift+KeyO');
	await expect(translation).toHaveCount(0);
	await report(page, {
		kind: 'done',
		result: {
			selected: 'chrome',
			fromCache: true,
			provenance: { actual: 'nano', elapsedMs: 215 },
			page: { ...size, regions: [region] },
			patches: []
		}
	});
	await expect(page.locator('[data-yomi-frame="done"]')).toBeAttached();
	await expect(translation).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Translation', exact: true })).toHaveAttribute(
		'title',
		"Translation · Saved · Gemini Nano (215 ms) · Selected: Chrome's translator"
	);
	await page.keyboard.press('Alt+Shift+KeyO');
	await expect(translation).toHaveCount(1);

	await page.keyboard.down('Shift');
	await expect(translation).toHaveCount(0);
	await page.keyboard.up('Shift');
	await expect(translation).toHaveCount(1);
});

async function hoverBelowStickyBars(image: Locator): Promise<void> {
	await image.evaluate((element) =>
		window.scrollBy({ top: element.getBoundingClientRect().top - 300, behavior: 'instant' })
	);
	await image.hover({ position: { x: 100, y: 200 } });
}

test('a download asks for the chosen lettering at the size the image shows on screen', async ({
	page
}) => {
	await page.setViewportSize({ width: 1280, height: 1800 });
	await page.getByRole('button', { name: 'Lettering', exact: true }).click();
	const pick = async (select: string, option: string) => {
		await page.getByRole('combobox', { name: select, exact: true }).click();
		await page.getByRole('option', { name: option, exact: true }).click();
	};
	await pick('Font', 'Bangers');
	await page.getByRole('switch', { name: 'Capital letters' }).click();
	await page.getByRole('radio', { name: 'Thick' }).click();

	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await hoverBelowStickyBars(image);
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	await expect(page.locator('[data-yomi-frame="working"]')).toBeAttached();
	const box = { x1: 100, y1: 100, x2: 300, y2: 300 };
	const region = { kind: 'free' as const, texts: [box], source: '\u732b', translation: 'A cat' };
	await report(page, {
		kind: 'done',
		result: { ...freshChrome, page: { width: 1000, height: 1400, regions: [region] }, patches: [] }
	});

	await pick('Translate into', 'Spanish');
	await hoverBelowStickyBars(image);

	const composed = page.evaluate(
		() =>
			new Promise<unknown>((resolve) =>
				window.addEventListener(
					'test:compose',
					(event) => resolve(event instanceof CustomEvent && event.detail.request),
					{ once: true }
				)
			)
	);
	await page.getByRole('button', { name: 'More actions' }).click();
	await page.getByRole('menuitem', { name: 'Download', exact: true }).click();
	const shown = await image.boundingBox();
	expect(await composed).toMatchObject({
		lettering: { fonts: { en: 'bangers' }, uppercase: true, outline: 'thick' },
		targetLanguage: 'en',
		scale: expect.closeTo((shown?.width ?? 0) / 1000, 2)
	});
});

test('the button over an image keeps its size through the steps of a job', async ({ page }) => {
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	const progress = (step: JobProgress) => report(page, { kind: 'progress', progress: step });
	const button = (name: string) =>
		page.locator('[data-yomi-frame]').getByRole('button', { name, exact: true });
	const width = async (name: string) => {
		await expect(button(name)).toBeVisible();
		return button(name).evaluate(async (element: HTMLElement) => {
			await Promise.all(element.getAnimations().map(({ finished }) => finished));
			return element.offsetWidth;
		});
	};

	await image.evaluate((element) => {
		element.style.width = '399px';
		element.style.maxWidth = 'none';
	});
	await hoverBelowStickyBars(image);
	const idle = await width('Translate');
	await button('Translate').click();
	await progress({ kind: 'stage', stage: 'detect' });
	expect(await width('Finding text')).toBe(idle);
	await progress({ kind: 'download', progress: { loaded: 45, total: 100 } });
	await expect(button('Downloading 45%').getByText('Downloading 45%')).toBeVisible();
	expect(await width('Downloading 45%')).toBeGreaterThan(idle);

	await image.evaluate((element) => (element.style.width = '400px'));
	await progress({ kind: 'stage', stage: 'read' });
	await expect(button('Reading').getByText('Translating')).toBeVisible();
	const reading = await width('Reading');
	await progress({ kind: 'stage', stage: 'translate' });
	expect(await width('Translating')).toBe(reading);
});

test('an area selected over a translated image replaces that part of its translation', async ({
	page
}) => {
	await page.evaluate(() => {
		const share = async () => {
			const canvas = document.createElement('canvas');
			canvas.width = innerWidth;
			canvas.height = innerHeight;
			const stream = canvas.captureStream();
			setInterval(() => canvas.getContext('2d')?.fillRect(0, 0, innerWidth, innerHeight), 50);
			return stream;
		};
		Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value: share });
	});
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await hoverBelowStickyBars(image);
	const box = await image.boundingBox();
	if (!box) throw new Error('The image has no box');
	const area = { x: box.x + 20, y: box.y + 20, width: box.width - 40, height: 320 };
	const lower = { x: area.x + 5, y: area.y + 80, width: area.width - 10, height: 200 };
	const seen = () => page.screenshot({ clip: lower, animations: 'disabled' });

	await page.mouse.move(5, 400);
	const original = await seen();
	await image.hover({ position: { x: 100, y: 200 } });
	await page.keyboard.press('Alt+Shift+KeyM');
	await expect(page.locator('[data-yomi-frame="working"]')).toBeAttached();
	const done = (width: number, height: number, translation: string) => {
		const texts = [{ x1: 60, y1: 160, x2: width - 60, y2: 400 }];
		const region = { kind: 'free' as const, texts, source: '猫', translation };
		return report(page, {
			kind: 'done',
			result: { ...freshChrome, page: { width, height, regions: [region] }, patches: [] }
		});
	};
	await done(1000, 1400, 'A cat sleeps');
	await expect(page.locator('[data-yomi-frame="done"] canvas')).toHaveCount(1);
	await page.mouse.move(5, 400);
	await expect.poll(async () => (await seen()).equals(original)).toBe(false);

	await page.keyboard.press('Alt+Shift+KeyY');
	await expect(page.getByRole('application', { name: 'Area to translate' })).toBeVisible();
	await page.mouse.move(area.x, area.y);
	await page.mouse.down();
	await page.mouse.move(area.x + area.width, area.y + area.height);
	await page.mouse.up();
	const frame = page.locator('[data-yomi-area]');
	await expect(frame).toHaveAttribute('data-yomi-frame', 'working');
	await done(area.width, area.height, '');
	await expect(frame).toHaveAttribute('data-yomi-frame', 'done');
	await page.mouse.move(5, 400);
	await expect.poll(async () => (await seen()).equals(original)).toBe(true);

	await page.mouse.move(area.x + 100, area.y + 200);
	await frame.getByRole('button', { name: 'Close translation' }).click();
	await page.mouse.move(5, 400);
	await expect.poll(async () => (await seen()).equals(original)).toBe(false);
});

test('only a user action chooses from the menu on a narrow image', async ({ page }) => {
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await image.evaluate((element) => {
		element.style.width = '399px';
		element.style.maxWidth = 'none';
	});
	const working = page.locator('[data-yomi-frame="working"]');
	const done = () =>
		report(page, {
			kind: 'done',
			result: { ...freshChrome, page: { width: 1000, height: 1400, regions: [] }, patches: [] }
		});
	await hoverBelowStickyBars(image);
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	await expect(working).toBeAttached();
	await done();

	const more = page.getByRole('button', { name: 'More actions' });
	const again = page.getByRole('menuitem', { name: 'Retranslate' });
	await more.click();
	await again.evaluate((item: HTMLElement) => item.click());
	await expect(again).toHaveCount(0);
	await expect(page.locator('[data-yomi-frame="done"]')).toBeAttached();

	await more.click();
	await again.click();
	await expect(working).toBeAttached();
	await done();

	await image.hover({ position: { x: 100, y: 200 } });
	await more.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('menuitem').first()).toBeFocused();
	await page.keyboard.press('End');
	await expect(again).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(working).toBeAttached();
});

test('Translate this page tries again the images that failed', async ({ page }) => {
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await hoverBelowStickyBars(image);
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

test('only a user action saves a glossary term and retranslates the image', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 1800 });
	await hoverBelowStickyBars(page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true }));
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	await expect(page.locator('[data-yomi-frame="working"]')).toBeAttached();
	const box = { x1: 100, y1: 100, x2: 300, y2: 300 };
	const region = { kind: 'free' as const, texts: [box], source: '猫', translation: 'Cat' };
	await report(page, {
		kind: 'done',
		result: { ...freshChrome, page: { width: 1000, height: 1400, regions: [region] }, patches: [] }
	});
	await page.getByRole('button', { name: 'More actions' }).click();
	await page.getByRole('menuitem', { name: 'Add a term' }).click();
	const term = page.locator('[data-yomi-frame]').getByLabel('Term', { exact: true });
	await page.getByRole('list', { name: 'Bubbles on this page' }).getByText('猫').selectText();
	await expect(term).toHaveValue('猫');
	await page.locator('[data-yomi-frame]').getByLabel('Translation', { exact: true }).fill('Kitty');
	const save = page.getByRole('button', { name: 'Save and translate' });
	await save.evaluate((button) => {
		if (!(button instanceof HTMLButtonElement)) throw new Error('Expected a save button');
		button.click();
		button.form?.requestSubmit();
	});
	await expect(save).toBeEnabled();
	await save.click();
	await expect(page.locator('[data-yomi-frame="working"]')).toBeAttached();
});

test('changing a separate preference in another tab preserves translation notes', async ({
	page,
	context
}) => {
	const other = await context.newPage();
	await other.goto('/playground', { waitUntil: 'networkidle' });
	for (const tab of [page, other])
		await tab.getByRole('button', { name: 'Translation notes' }).click();
	const notes = (tab: Page) => tab.getByRole('textbox', { name: 'Notes', exact: true });
	await page.bringToFront();
	await notes(page).fill('Keep the original name.');
	await other.bringToFront();
	await expect(notes(other)).toHaveValue('Keep the original name.');
	await other.locator('#in-page-hover').click();
	await page.reload({ waitUntil: 'networkidle' });
	await page.getByRole('button', { name: 'Translation notes' }).click();
	await expect(notes(page)).toHaveValue('Keep the original name.');
});

test('a site address without a hostname cannot replace a global term', async ({ page }) => {
	await page.getByRole('button', { name: 'Glossary', exact: true }).click();
	const source = page.getByRole('textbox', { name: 'Term', exact: true });
	const target = page.getByRole('textbox', { name: 'Translation', exact: true });
	const add = page.getByRole('button', { name: 'Add term', exact: true });
	await source.fill('猫');
	await target.fill('Cat');
	await add.click();
	await expect(page.getByText('猫 → Cat', { exact: true })).toBeVisible();
	await source.fill('猫');
	await target.fill('Kitty');
	await page.getByRole('textbox', { name: 'Site', exact: true }).fill('file:///tmp/manga.html');
	await add.click();
	await expect(page.getByText('file:///tmp/manga.html is not a site address.')).toBeVisible();
	await expect(page.getByText('猫 → Cat', { exact: true })).toBeVisible();
});

test('a language pack download works without storage and frees the language when it leaves', async ({
	page
}) => {
	await page.addInitScript(() => {
		const { getItem, setItem } = Storage.prototype;
		const check = (key: string): void => {
			if (key.startsWith('yomi-chrome-download')) throw new DOMException('Denied', 'SecurityError');
		};
		Storage.prototype.getItem = function (key) {
			check(key);
			return getItem.call(this, key);
		};
		Storage.prototype.setItem = function (key, value) {
			check(key);
			setItem.call(this, key, value);
		};
		Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => ({}) } });
		Object.defineProperty(window, 'Translator', {
			value: {
				availability: async () => 'downloading',
				create: ({
					monitor,
					signal
				}: {
					monitor: (target: EventTarget) => void;
					signal: AbortSignal;
				}) => {
					const target = new EventTarget();
					monitor(target);
					target.dispatchEvent(new ProgressEvent('downloadprogress', { loaded: 0.5, total: 1 }));
					return new Promise((_, reject) => {
						signal.addEventListener('abort', () => reject(signal.reason));
					});
				}
			}
		});
	});
	await page.reload({ waitUntil: 'networkidle' });
	const language = page.getByLabel('Translate into');
	await expect(page.getByText('50%', { exact: true })).toBeVisible();
	await expect(language).toBeDisabled();
	await page.getByLabel('Translator', { exact: true }).click();
	await page.getByRole('option', { name: 'Local model' }).click();
	await expect(language).toBeEnabled();
});
