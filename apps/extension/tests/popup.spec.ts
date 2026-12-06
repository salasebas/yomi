import { chromium, expect, test as base, type Worker } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const extension = fileURLToPath(new URL('../.output/chrome-mv3', import.meta.url));
const playground = 'http://localhost:4321/playground';

/** A page the reader translates, has translated or failed to translate; a hovered page is `idle`. */
const started = 'yomi-reader [data-yomi-frame]:not([data-yomi-frame="idle"])';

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

test('the popup translates the open page without turning on its site', async ({
	context,
	extensionOrigin
}) => {
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const popup = await context.newPage();
	await popup.goto(`${extensionOrigin}/popup.html`);
	await page.bringToFront();
	await popup.reload();

	const closed = popup.waitForEvent('close');
	await popup.getByRole('button', { name: 'Translate this page' }).click();
	await closed;
	await expect(page.locator(started).first()).toBeAttached();

	const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
	const stored = await worker.evaluate(() => chrome.storage.local.get('settings'));
	expect(stored.settings?.autoTranslateSites ?? []).not.toContain('localhost');
});

/** Fires a Chrome event in the service worker as if the user clicked the image menu or pressed a shortcut. */
async function fire(worker: Worker, event: 'image-menu' | 'command', id: string): Promise<void> {
	await worker.evaluate(
		async ({ event, id }) => {
			const [tab] = await chrome.tabs.query({ url: 'http://localhost/*' });
			if (!tab) throw new Error('The playground tab is missing');
			const target =
				event === 'image-menu' ? chrome.contextMenus.onClicked : chrome.commands.onCommand;
			const args =
				event === 'image-menu'
					? [{ menuItemId: id, frameId: 0, editable: false, pageUrl: tab.url ?? '' }, tab]
					: [id, tab];
			const dispatch: unknown = Reflect.get(target, 'dispatch');
			if (typeof dispatch !== 'function') throw new Error('Chrome no longer exposes dispatch');
			Reflect.apply(dispatch, target, args);
		},
		{ event, id }
	);
}

test('shortcuts and the image menu reach the page under them', async ({ context }) => {
	const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const frames = page.locator(started);

	await page
		.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true })
		.click({ button: 'right' });
	await fire(worker, 'image-menu', 'translate');
	await expect(frames).toHaveCount(1);

	await fire(worker, 'command', 'translate-page');
	await expect.poll(() => frames.count()).toBeGreaterThan(1);
});
