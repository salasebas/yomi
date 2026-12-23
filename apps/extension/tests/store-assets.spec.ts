import { chromium, expect, test as base, type Locator, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const extension = fileURLToPath(new URL('../.output/chrome-mv3', import.meta.url));
const profile = fileURLToPath(
	new URL('../node_modules/.cache/store-assets-profile', import.meta.url)
);
const assets = fileURLToPath(new URL('../store-assets/', import.meta.url));
const web = `http://localhost:${process.env.PORT ?? 4321}`;
const mangaPage = '/samples/ja/peppercarrot-e01p02-1200.jpg';
const pageTitle = 'Pepper & Carrot, episode 1, page 2';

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

async function openReader(page: Page, language: 'en' | 'es', copies: 1 | 2): Promise<Locator> {
	const readerUrl = `${web}/store/reader/${language}`;
	const images = Array.from(
		{ length: copies },
		() => `<img src="${mangaPage}" alt="${pageTitle}">`
	).join('');
	await page.route(readerUrl, (route) =>
		route.fulfill({
			contentType: 'text/html',
			body: `<!doctype html><title>${pageTitle}</title><style>body{margin:0;display:flex;justify-content:center;gap:48px;background:#121212}img{display:block;height:100vh}</style>${images}`
		})
	);
	await page.goto(readerUrl);
	const image = page.getByRole('img', { name: pageTitle });
	await expect(image).toHaveCount(copies);
	for (const each of await image.all())
		await each.evaluate((node: HTMLImageElement) => node.decode());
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
	await options.goto(`${extensionOrigin}/options.html#storage`);
	await expect(options.getByText(/\d pages?$/)).toBeVisible();
	const clearSaved = options.getByRole('button', { name: 'Clear saved translations' });
	if (await clearSaved.isEnabled()) {
		await clearSaved.click();
		await options.getByRole('alertdialog').getByRole('button', { name: 'Clear' }).click();
		await expect(options.getByText(/(^| )0 pages$/)).toBeVisible();
	}
	const localModel = options.locator('[data-model]').filter({ hasText: 'Qwen3 4B' }).first();
	await expect(localModel).not.toHaveAttribute('data-status', 'checking');
	if ((await localModel.getAttribute('data-status')) !== 'downloaded') {
		await localModel.getByRole('button', { name: /^(Download|Resume) Qwen3 4B/ }).click();
	}
	await expect(localModel).toHaveAttribute('data-status', 'downloaded', {
		timeout: 45 * 60_000
	});

	const page = await context.newPage();
	const translateButton = await test.step('a page with the Translate button', async () => {
		const image = await openReader(page, 'en', 1);
		await image.hover();
		await expect(
			page.locator('yomi-reader').getByRole('button', { name: 'Translate', exact: true })
		).toBeVisible();
		return page.screenshot();
	});

	const { comparison, translatedPage } =
		await test.step('the original and the translation side by side', async () => {
			const translated = (await openReader(page, 'en', 2)).last();
			await translate(page, translated);
			await moveAway(page);
			return { comparison: await page.screenshot(), translatedPage: await translated.screenshot() };
		});

	const settings = await test.step('the settings', async () => {
		await options.goto(`${extensionOrigin}/options.html`);
		await expect(options.getByRole('radio', { name: 'Local model' })).toBeChecked();
		await expect(options.getByText('Ready', { exact: true })).toBeVisible();
		return options.screenshot();
	});

	const lettering = await test.step('the lettering settings', async () => {
		await options.goto(`${extensionOrigin}/options.html#lettering`);
		await expect(options.getByRole('switch', { name: 'Capital letters' })).toBeVisible();
		await options.evaluate(() => document.fonts.ready);
		return options.screenshot();
	});

	const spanish = await test.step('a page translated into Spanish', async () => {
		await setTarget('es');
		const image = await openReader(page, 'es', 1);
		await translate(page, image);
		return page.screenshot();
	});

	const promo = await test.step('the small promo tile', async () => {
		const tile = await context.newPage();
		await tile.setViewportSize({ width: 440, height: 280 });
		await tile.route(`${web}${mangaPage}`, (route) =>
			route.fulfill({ contentType: 'image/png', body: translatedPage })
		);
		const promoUrl = `${web}/store/promo-tile`;
		const response = await tile.goto(promoUrl);
		expect(response?.ok(), `Could not load ${promoUrl}`).toBe(true);
		await tile.locator('main img').evaluate((node: HTMLImageElement) => node.decode());
		await tile.evaluate(() => document.querySelector('astro-dev-toolbar')?.remove());
		return tile.screenshot();
	});

	await Promise.all([
		writeFile(`${assets}screenshot-1-translate.png`, translateButton),
		writeFile(`${assets}screenshot-2-side-by-side.png`, comparison),
		writeFile(`${assets}screenshot-3-settings.png`, settings),
		writeFile(`${assets}screenshot-4-spanish.png`, spanish),
		writeFile(`${assets}screenshot-5-lettering.png`, lettering),
		writeFile(`${assets}promo-tile-small.png`, promo)
	]);
});
