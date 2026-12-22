import { chromium, expect, test as base, type Worker } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const extension = fileURLToPath(new URL('../.output/chrome-mv3', import.meta.url));
const playground = 'http://localhost:4321/playground';

/** A page the reader translates, has translated or failed to translate; a hovered page is `idle`. */
const started = 'yomi-reader [data-yomi-frame]:not([data-yomi-frame="idle"])';

const test = base.extend<{ extensionOrigin: string; translatorApi: boolean }>({
	translatorApi: [true, { option: true }],
	context: async ({ headless, translatorApi }, use) => {
		const context = await chromium.launchPersistentContext('', {
			channel: 'chromium',
			headless,
			colorScheme: 'dark',
			reducedMotion: 'reduce',
			args: [
				...(translatorApi ? [] : ['--disable-features=TranslationAPI']),
				`--disable-extensions-except=${extension}`,
				`--load-extension=${extension}`
			]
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
	const translate = first
		.locator('yomi-reader')
		.getByRole('button', { name: 'Translate', exact: true });
	await expect(translate).toBeVisible();
	await translate.click({ trial: true, timeout: 5_000 });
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

test('Settings turns off the buttons over images', async ({ context, extensionOrigin }) => {
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	await page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true }).hover();
	const translate = page
		.locator('yomi-reader')
		.getByRole('button', { name: 'Translate', exact: true });
	await expect(translate).toBeVisible();

	const options = await context.newPage();
	await options.goto(`${extensionOrigin}/options.html`);
	const hoverButtons = options.getByRole('switch', { name: 'Show buttons on hover' });
	await expect(hoverButtons).toBeChecked();
	await hoverButtons.click();
	await expect(translate).toHaveCount(0);

	await hoverButtons.click();
	await expect(translate).toBeVisible();
});

test('the buttons over an image narrower than 400 pixels show only their icons', async ({
	context
}) => {
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	const translate = page
		.locator('yomi-reader')
		.getByRole('button', { name: 'Translate', exact: true });

	for (const [width, iconOnly] of [
		[399, true],
		[400, false]
	] as const) {
		await image.evaluate((element, width) => {
			element.style.width = `${width}px`;
			element.style.maxWidth = 'none';
		}, width);
		await image.hover();
		await expect(translate).toBeVisible();
		await expect
			.poll(async () => {
				const box = await translate.boundingBox();
				return box !== null && box.width === box.height;
			})
			.toBe(iconOnly);
	}
});

test('a click inside the buttons over an image stays off the page', async ({ context }) => {
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await image.evaluate((element) =>
		element.addEventListener('click', () => element.setAttribute('data-clicked', ''))
	);
	const reader = page.locator('yomi-reader');
	await image.hover();
	await reader.getByRole('button', { name: 'Translate', exact: true }).click();
	const tryAgain = reader.getByRole('button', { name: 'Try again' });
	await expect(tryAgain).toBeVisible();

	const alert = await reader.getByRole('alert').boundingBox();
	const buttons = await tryAgain.boundingBox();
	if (!alert || !buttons) throw new Error('The error and its buttons have no box');
	const gap = (alert.y + alert.height + buttons.y) / 2;
	await page.mouse.click(buttons.x + buttons.width / 2, gap);
	await expect(image).not.toHaveAttribute('data-clicked');
});

test('the buttons over an image stay below the bars pinned over the page', async ({ context }) => {
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 7', exact: true });
	const filters = page.locator('.filter-bar');
	await image.evaluate((element) =>
		window.scrollBy({ top: element.getBoundingClientRect().top + 60, behavior: 'instant' })
	);
	const bar = await filters.boundingBox();
	const box = await image.boundingBox();
	if (!bar || !box) throw new Error('The filters or the image have no box');
	const barBottom = bar.y + bar.height;
	expect(box.y).toBeLessThan(barBottom);

	const translate = page
		.locator('yomi-reader')
		.getByRole('button', { name: 'Translate', exact: true });
	await page.mouse.move(box.x + box.width / 2, barBottom + 100);
	await expect(translate).toBeVisible();
	const button = await translate.boundingBox();
	expect(button?.y).toBeGreaterThanOrEqual(barBottom);

	await page.mouse.move(box.x + box.width / 2, barBottom - 10);
	await expect(translate).toHaveCount(0);
});

test('the popup turns on its site and downloads a missing language in place of translating', async ({
	context,
	extensionOrigin
}) => {
	await context.addInitScript(() => {
		Object.defineProperty(window, 'Translator', {
			value: {
				availability: async ({ targetLanguage }: { targetLanguage: string }) =>
					targetLanguage === 'es' ? 'downloadable' : 'available',
				create: ({ signal }: { signal: AbortSignal }) =>
					new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
			}
		});
	});
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const popup = await context.newPage();
	await popup.goto(`${extensionOrigin}/popup.html`);
	await page.bringToFront();
	await popup.reload();

	const language = popup.getByRole('button', { name: /^Translate into:/ });
	const translate = popup.getByRole('button', { name: 'Translate this page' });
	const download = popup.getByRole('button', { name: 'Download Spanish' });
	await language.click();
	await popup.getByRole('radio', { name: 'Spanish' }).click();
	await download.click();
	await expect(language).toBeDisabled();
	await popup.getByRole('button', { name: 'Stop Spanish download' }).click();
	await expect(download).toBeVisible();
	await popup.getByRole('radio', { name: 'English' }).click();
	await expect(translate).toBeVisible();

	await popup.getByRole('button', { name: 'When to translate: when you ask' }).click();
	await expect(popup.getByText('Only on localhost.')).toBeVisible();
	await popup.getByRole('radio', { name: 'As you scroll' }).click();
	await expect(translate).toHaveCount(0);
	await expect(page.locator(started).first()).toBeAttached();
	const sites = () =>
		popup.evaluate(async () => {
			const { settings } = await chrome.storage.local.get('settings');
			return settings.autoTranslateSites;
		});
	await expect.poll(sites).toEqual(['localhost']);
	await popup.getByRole('radio', { name: 'When you ask' }).click();
	await expect.poll(sites).toEqual([]);
});

test('the popup translates the open page without turning on its site', async ({
	context,
	extensionOrigin
}) => {
	await context.addInitScript(() => {
		Object.defineProperty(window, 'Translator', {
			value: { availability: async () => 'available' }
		});
	});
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

test('Chrome assigns every shortcut Yomi suggests', async ({ context }) => {
	const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
	const unassigned = await worker.evaluate(async () => {
		const suggested = chrome.runtime.getManifest().commands ?? {};
		const commands = await chrome.commands.getAll();
		return commands
			.filter(({ name, shortcut }) => name && suggested[name]?.suggested_key && !shortcut)
			.map(({ name }) => name);
	});
	expect(unassigned).toEqual([]);
});

/** Fires `commands.onCommand` in the service worker as if the user pressed the shortcut. */
async function press(worker: Worker, command: string): Promise<void> {
	await worker.evaluate(async (command) => {
		const [tab] = await chrome.tabs.query({ url: 'http://localhost/*' });
		if (!tab) throw new Error('The playground tab is missing');
		const dispatch: unknown = Reflect.get(chrome.commands.onCommand, 'dispatch');
		if (typeof dispatch !== 'function') throw new Error('Chrome no longer exposes dispatch');
		Reflect.apply(dispatch, chrome.commands.onCommand, [command, tab]);
	}, command);
}

test('the shortcuts translate the image under a still pointer, then the page', async ({
	context
}) => {
	const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const frames = page.locator(started);

	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await image.hover();
	await press(worker, 'translate-image');
	await expect(frames).toHaveCount(1);

	const nextPage = await page
		.getByRole('img', { name: 'Tojime no Siora, p. 7', exact: true })
		.getAttribute('src');
	if (!nextPage) throw new Error('The next page has no source');
	await image.evaluate(async (element, source) => {
		if (!(element instanceof HTMLImageElement)) throw new Error('Not an image');
		element.removeAttribute('srcset');
		element.src = source;
		await element.decode();
	}, nextPage);
	await expect(frames).toHaveCount(0);
	await press(worker, 'translate-image');
	await expect(frames).toHaveCount(1);

	await press(worker, 'translate-page');
	await expect.poll(() => frames.count()).toBeGreaterThan(1);
});

test.describe("in a browser without Chrome's translator", () => {
	test.use({ translatorApi: false });
	test('repeating an area outside the viewport keeps its frame', async ({
		context,
		extensionOrigin
	}) => {
		const page = await context.newPage();
		await page.goto(playground);
		await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
		await page.bringToFront();
		const worker = context
			.serviceWorkers()
			.find((worker) => worker.url().startsWith(extensionOrigin));
		if (!worker) throw new Error('Extension worker did not start');
		const repeat = () =>
			worker.evaluate(async () => {
				const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
				if (tab?.id === undefined) throw new Error('No active tab');
				await chrome.tabs.sendMessage(tab.id, {
					type: 'run-command',
					command: 'repeat-area'
				});
			});
		const reader = page.locator('yomi-reader');
		await repeat();
		await expect(reader.getByRole('application', { name: 'Area to translate' })).toBeVisible();
		await page.mouse.move(100, 150);
		await page.mouse.down();
		await page.mouse.move(540, 550);
		await page.mouse.up();
		const area = reader.locator('[data-yomi-area]');
		await expect(area.getByText('Choose a translator')).toBeVisible();
		await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'instant' }));
		await expect(area).not.toBeInViewport();
		await repeat();
		await expect(
			reader.getByText('Scroll the area into view to translate it again.')
		).toBeVisible();
		await expect(area.getByText('Choose a translator')).toHaveCount(1);
	});

	test('the first translation asks for another translator', async ({
		context,
		extensionOrigin
	}) => {
		const page = await context.newPage();
		await page.goto(playground);
		await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
		const reader = page.locator('yomi-reader');
		const first = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
		await first.hover();
		await reader.getByRole('button', { name: 'Translate', exact: true }).click();
		await expect(reader.getByText('Choose a translator')).toBeVisible();

		await page.getByRole('img', { name: 'Tojime no Siora, p. 7', exact: true }).hover();
		await reader.getByRole('button', { name: 'Translate', exact: true }).click();
		await expect(reader.getByRole('button', { name: 'Your API key' })).toHaveCount(2);
		await reader.getByRole('button', { name: 'Your API key' }).last().click();
		await expect
			.poll(() => context.pages().some((open) => open.url() === `${extensionOrigin}/options.html`))
			.toBe(true);
		const options = context
			.pages()
			.find((open) => open.url() === `${extensionOrigin}/options.html`);
		if (!options) throw new Error('Settings did not open');
		await options.getByLabel('API key').fill('test-key');
		await options.getByLabel('Model').fill('test-model');
		await first.hover();
		await expect(reader.getByRole('button', { name: 'Translate', exact: true })).toBeVisible();
		await expect(reader.getByText('Choose a translator')).toHaveCount(0);

		await expect
			.poll(() => options.evaluate(() => chrome.storage.local.get(null)))
			.toMatchObject({
				settings: { translator: 'api' },
				apiConnection: { provider: 'gemini', apiKey: 'test-key', model: 'test-model' }
			});
	});
});

test('editing a model in another settings page preserves a cleared key', async ({
	context,
	extensionOrigin
}) => {
	const options = await context.newPage();
	await options.goto(`${extensionOrigin}/options.html`);
	await options.evaluate(() =>
		chrome.storage.local.set({
			settings: { translator: 'api' },
			apiConnection: { provider: 'openai', model: 'initial', apiKey: 'test-key' }
		})
	);
	const popup = await context.newPage();
	await popup.goto(`${extensionOrigin}/popup.html`);
	const other = await context.newPage();
	await other.goto(`${extensionOrigin}/options.html`);
	await expect(other.getByLabel('API key', { exact: true })).toHaveValue('test-key');
	await expect(popup.getByRole('button', { name: 'Translate this page' })).toBeVisible();
	await options.getByLabel('API key', { exact: true }).fill('');
	await expect(other.getByLabel('API key', { exact: true })).toHaveValue('');
	await expect(popup.getByRole('button', { name: 'Add your API key' })).toBeVisible();
	await other.getByLabel('Model', { exact: true }).fill('updated');
	await expect(options.getByLabel('Model', { exact: true })).toHaveValue('updated');
	await expect
		.poll(() => options.evaluate(() => chrome.storage.local.get('apiConnection')))
		.toEqual({
			apiConnection: { provider: 'openai', model: 'updated', apiKey: '' }
		});
});

test('Gemini Nano is opt-in and downloads only on a click', async ({
	context,
	extensionOrigin
}) => {
	await context.addInitScript(() => {
		Object.defineProperty(window, 'LanguageModel', {
			value: {
				availability: async () =>
					localStorage.getItem('installed') ? 'available' : 'downloadable',
				create: async () => {
					if (!navigator.userActivation.isActive) throw new Error('User activation required');
					localStorage.setItem('installed', 'yes');
					return { destroy() {} };
				}
			}
		});
	});
	const popup = await context.newPage();
	await popup.goto(extensionOrigin + '/popup.html');
	await popup.getByRole('button', { name: 'Translator: Chrome' }).click();
	await popup.getByRole('radio', { name: 'Gemini Nano' }).click();
	const download = popup.getByRole('button', { name: 'Download Gemini Nano' });
	await expect(download).toBeVisible();

	const settings = await context.newPage();
	await settings.goto(extensionOrigin + '/options.html');
	await expect(settings.getByRole('combobox', { name: 'Translator' })).toHaveValue('nano');
	const help = settings.getByRole('button', { name: 'How to set up Gemini Nano' });
	await help.press('Enter');
	const setup = settings.getByRole('dialog', { name: 'Gemini Nano setup' });
	await expect(setup.getByRole('link', { name: 'Chrome requirements' })).toBeVisible();
	await settings.keyboard.press('Escape');
	await expect(setup).toBeHidden();
	await expect(help).toBeFocused();

	await download.click();
	await expect(download).toHaveCount(0);
	await expect(popup.getByRole('button', { name: 'Translate this page' })).toBeVisible();
	await settings.reload();
	await expect(settings.getByText('Chrome runs this model on your device.')).toBeVisible();
});

test('a reload lets the reader reconnect to Chrome progress and cancel each request independently', async ({
	context,
	extensionOrigin
}) => {
	await context.addInitScript(() => {
		for (const name of ['LanguageModel', 'Translator']) {
			Object.defineProperty(window, name, {
				value: {
					availability: async () => localStorage.getItem(name) ?? 'downloadable',
					create: async ({
						monitor,
						signal
					}: {
						monitor: (target: EventTarget) => void;
						signal: AbortSignal;
					}) => {
						if (!navigator.userActivation.isActive) throw new Error('User activation required');
						const joined = localStorage.getItem(name) === 'downloading';
						localStorage.setItem(name, 'downloading');
						const target = new EventTarget();
						monitor(target);
						target.dispatchEvent(
							new ProgressEvent('downloadprogress', { loaded: joined ? 0.6 : 0.25, total: 1 })
						);
						return new Promise((_, reject) => {
							signal.addEventListener('abort', () => {
								if (name === 'Translator') localStorage.removeItem(name);
								reject(signal.reason);
							});
						});
					}
				}
			});
		}
	});
	const settings = await context.newPage();
	await settings.goto(extensionOrigin + '/options.html');
	const translator = settings.getByRole('combobox', { name: 'Translator' });
	await translator.selectOption('nano');
	await settings.getByRole('button', { name: 'Download Gemini Nano' }).click();
	await expect(settings.getByText('25%', { exact: true })).toBeVisible();
	await settings.reload();
	const show = settings.getByRole('button', { name: 'Show progress for Gemini Nano' });
	await show.click();
	await expect(settings.getByText('60%', { exact: true })).toBeVisible();
	await settings.getByRole('button', { name: 'Download Japanese to English' }).click();
	await settings.getByRole('button', { name: 'Cancel Gemini Nano request' }).click();
	await expect(show).toBeVisible();
	await expect(settings.getByText('25%', { exact: true })).toBeVisible();
	await expect(translator).toBeDisabled();
	await settings.getByRole('button', { name: 'Cancel Japanese to English request' }).click();
	await expect(
		settings.getByRole('button', { name: 'Download Japanese to English' })
	).toBeVisible();
	await expect(translator).toBeEnabled();
	await settings.evaluate(() => localStorage.setItem('LanguageModel', 'available'));
	await expect(settings.getByText('Ready', { exact: true })).toBeVisible();
});
