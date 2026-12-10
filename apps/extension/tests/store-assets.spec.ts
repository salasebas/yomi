import { chromium, expect, test as base, type Locator, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const extension = fileURLToPath(new URL('../.output/chrome-mv3', import.meta.url));
const profile = fileURLToPath(
	new URL('../node_modules/.cache/store-assets-profile', import.meta.url)
);
const assets = fileURLToPath(new URL('../store-assets/', import.meta.url));
const web = `http://localhost:${process.env.PORT ?? 4321}`;
const mangaPage = '/samples/ja/openmantra-tojime_no_siora-004.jpg';
const readerUrl = `${web}/store/reader`;

const test = base.extend<{ extensionOrigin: string }>({
	context: async ({ headless }, use) => {
		const context = await chromium.launchPersistentContext(profile, {
			channel: 'chromium',
			headless,
			viewport: { width: 1280, height: 800 },
			deviceScaleFactor: 1,
			colorScheme: 'dark',
			reducedMotion: 'reduce',
			args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
		});
		try {
			await use(context);
		} finally {
			await context.close();
		}
	},
	extensionOrigin: async ({ context }, use) => {
		const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
		await use(`chrome-extension://${new URL(worker.url()).host}`);
	}
});

/** A plain manga reader: the page fits the window height, on a dark backdrop. */
async function openReader(page: Page, copies: 1 | 2): Promise<Locator> {
	const images = Array.from(
		{ length: copies },
		() => `<img src="${mangaPage}" alt="Tojime no Siora, page 4">`
	).join('');
	await page.route(readerUrl, (route) =>
		route.fulfill({
			contentType: 'text/html',
			body: `<!doctype html><title>Tojime no Siora 4</title><style>body{margin:0;display:flex;justify-content:center;gap:48px;background:#121212}img{display:block;height:100vh}</style>${images}`
		})
	);
	await page.goto(readerUrl);
	const image = page.getByRole('img', { name: 'Tojime no Siora, page 4' });
	for (const each of await image.all()) await expect(each).toHaveJSProperty('complete', true);
	return image;
}

async function translate(page: Page, image: Locator): Promise<void> {
	const reader = page.locator('yomi-reader');
	await image.hover();
	await reader.getByRole('button', { name: 'Translate', exact: true }).click();
	await expect(reader.getByRole('button', { name: 'Original' })).toBeVisible({
		timeout: 10 * 60_000
	});
}

async function moveAway(page: Page): Promise<void> {
	await page.mouse.move(0, 0);
	await expect(page.locator('yomi-reader').getByRole('button')).toHaveCount(0);
}

test('capture the Chrome Web Store screenshots and promo tile', async ({
	context,
	extensionOrigin
}) => {
	test.setTimeout(60 * 60_000);
	const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
	const setTarget = (targetLanguage: 'en' | 'es') =>
		worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
			translator: 'local',
			targetLanguage,
			onboarded: true
		});
	await setTarget('en');

	const options = await context.newPage();
	await options.goto(`${extensionOrigin}/options.html`);
	await expect(options.getByText(/^\d+ pages?, with the story so far/)).toBeVisible();
	const clearSaved = options.getByRole('button', { name: 'Clear', exact: true });
	if (await clearSaved.isEnabled()) {
		await clearSaved.click();
		await options.getByRole('alertdialog').getByRole('button', { name: 'Clear' }).click();
		await expect(options.getByText('0 pages, with the story so far')).toBeVisible();
	}
	const localModel = options.locator('[data-model]').filter({ hasText: 'Qwen3 4B' }).first();
	await expect(localModel).not.toHaveAttribute('data-status', 'checking');
	if ((await localModel.getAttribute('data-status')) !== 'downloaded') {
		await localModel.getByRole('button', { name: /^(Download|Resume)$/ }).click();
	}
	await expect(localModel).toHaveAttribute('data-status', 'downloaded', {
		timeout: 45 * 60_000
	});

	const page = await context.newPage();
	await test.step('a page with the Translate button', async () => {
		const image = await openReader(page, 1);
		await image.hover();
		await expect(
			page.locator('yomi-reader').getByRole('button', { name: 'Translate', exact: true })
		).toBeVisible();
		await page.screenshot({ path: `${assets}screenshot-1-translate.png` });
	});

	await test.step('the original and the translation side by side', async () => {
		const image = await openReader(page, 2);
		await translate(page, image.last());
		await moveAway(page);
		await page.screenshot({ path: `${assets}screenshot-2-side-by-side.png` });
	});

	await test.step('the settings', async () => {
		await options.reload();
		await expect(localModel).toHaveAttribute('data-status', 'downloaded');
		await options.screenshot({ path: `${assets}screenshot-3-settings.png` });
	});

	await test.step('a page translated into Spanish', async () => {
		await setTarget('es');
		const image = await openReader(page, 1);
		await translate(page, image);
		await page.screenshot({ path: `${assets}screenshot-4-spanish.png` });
		await setTarget('en');
	});

	await test.step('the small promo tile', async () => {
		const tile = await context.newPage();
		await tile.setViewportSize({ width: 440, height: 280 });
		await tile.goto(`${web}/store/promo-tile`, { waitUntil: 'networkidle' });
		await tile.evaluate(() => document.querySelector('astro-dev-toolbar')?.remove());
		await tile.screenshot({ path: `${assets}promo-tile-small.png` });
	});
});
