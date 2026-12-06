import { chromium, expect, test as base, type Locator } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const extension = fileURLToPath(new URL('../.output/chrome-mv3', import.meta.url));
const playground = 'http://localhost:4321/playground';

const test = base.extend<{ extensionOrigin: string }>({
	context: async ({ headless }, use) => {
		const context = await chromium.launchPersistentContext('', {
			channel: 'chromium',
			headless,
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

test('the popup pauses and resumes translation in open tabs', async ({
	context,
	extensionOrigin
}) => {
	const first = await context.newPage();
	const second = await context.newPage();
	await Promise.all([first.goto(playground), second.goto(playground)]);
	const extensionMessage = 'The Yomi extension runs on this page';
	await expect(first.getByText(extensionMessage)).toBeVisible();
	await expect(second.getByText(extensionMessage)).toBeVisible();

	const popup = await context.newPage();
	await popup.goto(`${extensionOrigin}/popup.html`);
	const enabled = popup.getByRole('switch', { name: 'Enable Yomi' });
	await expect(enabled).toBeChecked();
	await enabled.click();
	await expect(first.getByRole('combobox', { name: 'Translator' })).toBeVisible();
	await expect(second.getByRole('combobox', { name: 'Translator' })).toBeVisible();
	await expect(first.locator('yomi-reader')).toHaveCount(0);

	await Promise.all([popup.reload(), second.reload()]);
	await expect(enabled).not.toBeChecked();
	await expect(second.getByRole('combobox', { name: 'Translator' })).toBeVisible();
	await expect(second.locator('yomi-reader')).toHaveCount(0);

	await enabled.click();
	await expect(first.getByText(extensionMessage)).toBeVisible();
	await expect(second.getByText(extensionMessage)).toBeVisible();
	await first.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true }).hover();
	await expect(
		first.locator('yomi-reader').getByRole('button', { name: 'Translate', exact: true })
	).toBeVisible();
});

test('the popup and Settings use the same control surface in both modes', async ({
	context,
	extensionOrigin
}) => {
	const popup = await context.newPage();
	const options = await context.newPage();
	await Promise.all([
		popup.goto(`${extensionOrigin}/popup.html`),
		options.goto(`${extensionOrigin}/options.html`)
	]);
	const card = options
		.locator('[data-slot="card"]')
		.filter({ has: options.getByText('Translation', { exact: true }) });
	const darkMode = popup.getByRole('button', { name: 'Dark mode' });
	const optionsMode = options.getByRole('button', { name: 'Dark mode' });
	await expect(optionsMode).toHaveAttribute('aria-pressed', 'true');
	const darkSurface = await card.evaluate((element) => getComputedStyle(element).backgroundColor);
	await expect(popup.locator('body')).toHaveCSS('background-color', darkSurface);

	await darkMode.click();
	await expect(optionsMode).toHaveAttribute('aria-pressed', 'false');
	const lightSurface = await card.evaluate((element) => getComputedStyle(element).backgroundColor);
	await expect(popup.locator('body')).toHaveCSS('background-color', lightSurface);
});

test('Settings reveals the new theme when the popup changes mode', async ({
	context,
	extensionOrigin
}) => {
	const popup = await context.newPage();
	const options = await context.newPage();
	await Promise.all([
		popup.emulateMedia({ reducedMotion: 'no-preference' }),
		options.emulateMedia({ reducedMotion: 'no-preference' })
	]);
	await Promise.all([
		popup.goto(`${extensionOrigin}/popup.html`),
		options.goto(`${extensionOrigin}/options.html`)
	]);
	const optionsMode = options.getByRole('button', { name: 'Dark mode' });
	await expect(optionsMode).toHaveAttribute('aria-pressed', 'true');

	await Promise.all([
		options.waitForFunction(
			() =>
				document
					.getAnimations()
					.some(
						({ effect }) =>
							effect instanceof KeyframeEffect &&
							effect
								.getKeyframes()
								.some(
									({ clipPath }) => typeof clipPath === 'string' && clipPath.startsWith('circle(')
								)
					),
			undefined,
			{ timeout: 5_000 }
		),
		popup.getByRole('button', { name: 'Dark mode' }).click()
	]);
	await expect(optionsMode).toHaveAttribute('aria-pressed', 'false');
});

const NATIVE_SELECT = { MacIntel: true, 'Linux x86_64': false } as const;

async function choose(select: Locator, native: boolean, label: string): Promise<void> {
	if (native) {
		await select.selectOption({ label });
	} else {
		await select.click();
		await select.page().getByRole('option', { name: label, exact: true }).click();
	}
}

for (const [platform, native] of Object.entries(NATIVE_SELECT)) {
	test(`the popup sets the language of the site in the active tab on ${platform}`, async ({
		context,
		extensionOrigin
	}) => {
		const popup = await context.newPage();
		// The popup opens here as a tab, so its own tab is the active one; report a comic site instead.
		await popup.addInitScript((platform) => {
			Object.defineProperty(Navigator.prototype, 'platform', { get: () => platform });
			Object.assign(chrome.tabs, {
				query: async () => [{ url: 'https://comics.example/chapter-1' }]
			});
		}, platform);
		const options = await context.newPage();
		await Promise.all([
			popup.goto(`${extensionOrigin}/popup.html`),
			options.goto(`${extensionOrigin}/options.html`)
		]);
		const sites = options
			.locator('[data-slot="card"]')
			.filter({ has: options.getByText('Sites', { exact: true }) });
		await expect(sites.getByText('No sites yet.')).toBeVisible();

		const language = popup.getByLabel('Language on this site');
		if (native) await expect(language).toHaveValue('ja');
		else await expect(language).toHaveText('Japanese');
		expect(await language.evaluate((element) => element.tagName)).toBe(
			native ? 'SELECT' : 'BUTTON'
		);
		await choose(language, native, 'Korean');
		await expect(sites.getByText('comics.example')).toBeVisible();
		await expect(sites.getByText('Korean', { exact: true })).toBeVisible();

		await choose(language, native, 'Japanese');
		await expect(sites.getByText('No sites yet.')).toBeVisible();
	});
}
