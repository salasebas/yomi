import {
	chromium,
	expect,
	test as base,
	type Locator,
	type Page,
	type Worker
} from '@playwright/test';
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

/** Saves an empty English translation, so pressing Translate shows it without running a model. */
async function saveTranslation(
	extensionPage: Page,
	{ imageKey, pageUrl }: { imageKey: string; pageUrl: string }
): Promise<void> {
	await extensionPage.evaluate(
		async ({ imageKey, pageUrl }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open('yomi');
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const transaction = db.transaction('pages', 'readwrite');
			transaction.objectStore('pages').put({
				imageKey,
				target: 'en',
				bubblesOnly: false,
				pageUrl,
				pageTitle: 'Chapter',
				savedAt: Date.now(),
				width: 1000,
				height: 1400,
				regions: []
			});
			await new Promise<void>((resolve, reject) => {
				transaction.oncomplete = () => resolve();
				transaction.onerror = () => reject(transaction.error);
			});
			db.close();
		},
		{ imageKey, pageUrl }
	);
}

async function runCommand(worker: Worker, command: string): Promise<void> {
	await worker.evaluate(async (command) => {
		const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
		if (tab?.id === undefined) throw new Error('No active tab');
		await chrome.tabs.sendMessage(tab.id, { type: 'run-command', command });
	}, command);
}

async function setWidth(image: Locator, width: number): Promise<void> {
	await image.evaluate((element, width) => {
		element.style.width = `${width}px`;
		element.style.maxWidth = 'none';
	}, width);
}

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
		.filter({ has: options.getByRole('radiogroup', { name: 'Translator' }) });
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
	await options.goto(`${extensionOrigin}/options.html#page`);
	const hoverButtons = options.getByRole('switch', { name: 'Show buttons on hover' });
	await expect(hoverButtons).toBeChecked();
	await hoverButtons.click();
	await expect(translate).toHaveCount(0);

	await hoverButtons.click();
	await expect(translate).toBeVisible();
});

test('Settings hides Add a term and Download on a translated image', async ({
	context,
	extensionOrigin
}) => {
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await setWidth(image, 400);
	await image.hover();
	const imageKey = await image.evaluate((element: HTMLImageElement) => element.currentSrc);
	const options = await context.newPage();
	await options.goto(`${extensionOrigin}/options.html#page`);
	const termButton = options.getByRole('switch', { name: 'Add a term button' });
	const downloadButton = options.getByRole('switch', { name: 'Download button' });
	await expect(termButton).toBeChecked();
	await expect(downloadButton).toBeChecked();
	await saveTranslation(options, { imageKey, pageUrl: page.url() });

	await page.bringToFront();
	await image.hover();
	const reader = page.locator('yomi-reader');
	await reader.getByRole('button', { name: 'Translate', exact: true }).click();
	const addTerm = reader.getByRole('button', { name: 'Add a term' });
	const download = reader.getByRole('button', { name: 'Download', exact: true });
	await expect(addTerm).toBeVisible();
	await expect(download).toBeVisible();

	await termButton.click();
	await expect(addTerm).toHaveCount(0);
	await expect(download).toBeVisible();

	await downloadButton.click();
	await expect(download).toHaveCount(0);
	await expect(reader.getByRole('button', { name: 'Original' })).toBeVisible();
	await expect(reader.getByRole('button', { name: 'Retranslate' })).toBeVisible();

	await options.reload();
	await expect(termButton).not.toBeChecked();
	await expect(downloadButton).not.toBeChecked();
	await termButton.click();
	await expect(addTerm).toBeVisible();
	await expect(download).toHaveCount(0);

	await options.getByRole('switch', { name: 'Show buttons on hover' }).click();
	await expect(termButton).toBeDisabled();
	await expect(downloadButton).toBeDisabled();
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
		await setWidth(image, width);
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

test('the menu on a narrow translated image follows Settings and the keyboard', async ({
	context,
	extensionOrigin
}) => {
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await setWidth(image, 399);
	const imageKey = await image.evaluate((element: HTMLImageElement) => element.currentSrc);
	const options = await context.newPage();
	await options.goto(`${extensionOrigin}/options.html#page`);
	await saveTranslation(options, { imageKey, pageUrl: page.url() });

	await page.bringToFront();
	await image.hover();
	const reader = page.locator('yomi-reader');
	await reader.getByRole('button', { name: 'Translate', exact: true }).click();
	const more = reader.getByRole('button', { name: 'More actions' });
	const items = reader.getByRole('menuitem');
	await more.click();
	await expect(items).toHaveText(['Add a term', 'Download', 'Retranslate']);
	const opened = context.waitForEvent('page');
	await items.filter({ hasText: 'Add a term' }).click();
	const form = await opened;
	await expect(form.getByRole('textbox', { name: 'Term', exact: true })).toBeVisible();
	await expect(items).toHaveCount(0);
	await form.close();

	await options.getByRole('switch', { name: 'Add a term button' }).click();
	await page.bringToFront();
	await image.hover();
	await more.focus();
	await page.keyboard.press('Enter');
	await expect(items).toHaveText(['Download', 'Retranslate']);
	await page.keyboard.press('Escape');
	await expect(items).toHaveCount(0);
	await more.click();
	await expect(items).toHaveCount(2);
	await page.mouse.click(5, 400);
	await expect(items).toHaveCount(0);

	await options.getByRole('switch', { name: 'Download button' }).click();
	await image.hover();
	await expect(reader.getByRole('button', { name: 'Retranslate' })).toBeVisible();
	await expect(more).toHaveCount(0);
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

test('the buttons keep the corner of their image and go under the bars pinned over the page', async ({
	context
}) => {
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 7', exact: true });
	const scrollTopTo = (y: number) =>
		image.evaluate(
			(element, y) =>
				window.scrollBy({ top: element.getBoundingClientRect().top - y, behavior: 'instant' }),
			y
		);
	await scrollTopTo(0);
	const bar = await page.locator('.filter-bar').boundingBox();
	if (!bar) throw new Error('The filters have no box');
	const barBottom = bar.y + bar.height;
	await scrollTopTo(barBottom - 24);
	const box = await image.boundingBox();
	if (!box) throw new Error('The image has no box');

	const translate = page
		.locator('yomi-reader')
		.getByRole('button', { name: 'Translate', exact: true });
	await page.mouse.move(box.x + box.width / 2, barBottom + 100);
	await expect(translate).toBeVisible();
	const button = await translate.boundingBox();
	if (!button) throw new Error('The button has no box');
	expect(button.y).toBeCloseTo(box.y + 8, 0);
	expect(button.x + button.width).toBeCloseTo(box.x + box.width - 8, 0);
	const topmostAt = (y: number) =>
		page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [
			button.x + button.width / 2,
			y
		] as const);
	expect(await topmostAt(barBottom - 4)).not.toBe('YOMI-READER');
	expect(await topmostAt(barBottom + 4)).toBe('YOMI-READER');

	await page.mouse.move(box.x + box.width / 2, barBottom - 10);
	await expect(translate).toHaveCount(0);

	const footerTop = await image.evaluate((element) => {
		window.scrollBy({
			top: element.getBoundingClientRect().top - window.innerHeight + 72,
			behavior: 'instant'
		});
		const footer = document.createElement('footer');
		footer.style.cssText = 'position:fixed;inset:auto 0 0;height:60px;background:black;z-index:5';
		document.body.append(footer);
		return footer.getBoundingClientRect().top;
	});
	const strip = await image.boundingBox();
	if (!strip) throw new Error('The image has no box');
	expect(strip.y).toBeLessThan(footerTop);
	await page.mouse.move(strip.x + strip.width / 2, strip.y + 5);
	await expect(translate).toBeAttached();
	const topmost = await translate.evaluate((button, y) => {
		const { left, width } = button.getBoundingClientRect();
		return document.elementFromPoint(left + width / 2, y)?.tagName;
	}, footerTop + 2);
	expect(topmost).toBe('FOOTER');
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
	const download = popup.getByRole('button', { name: 'Download Spanish pack' });
	const sites = () =>
		popup.evaluate(async () => {
			const { settings } = await chrome.storage.local.get('settings');
			return settings.autoTranslateSites;
		});
	const scroll = popup.getByRole('switch', { name: 'Translate as you scroll' });
	await language.click();
	await popup.getByRole('radio', { name: 'Spanish' }).click();
	await download.click();
	await expect(language).toBeDisabled();
	await scroll.click();
	await expect.poll(sites).toEqual(['localhost']);
	await scroll.click();
	await expect.poll(sites).toEqual([]);
	await popup.getByRole('button', { name: 'Stop Spanish pack download' }).click();
	await expect(download).toBeVisible();
	await popup.getByRole('radio', { name: 'English' }).click();
	await expect(translate).toBeVisible();

	await expect(popup.getByText('Only on localhost')).toBeVisible();
	await scroll.click();
	await expect(translate).toHaveCount(0);
	await expect(page.locator(started).first()).toBeAttached();
	await expect.poll(sites).toEqual(['localhost']);
	await scroll.click();
	await expect.poll(sites).toEqual([]);
});

test('the popup waits to know what the translator needs before it translates', async ({
	context,
	extensionOrigin
}) => {
	await context.addInitScript(() => {
		Object.defineProperty(window, 'Translator', {
			value: {
				availability: () =>
					new Promise((resolve) =>
						window.addEventListener('test:answer', () => resolve('downloadable'))
					)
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

	await expect(popup.getByText('Only on localhost')).toBeVisible();
	await expect(popup.getByRole('button', { name: 'Translate this page' })).toBeDisabled();
	await expect(popup.getByRole('button', { name: 'Select area' })).toBeDisabled();
	await popup.evaluate(() => window.dispatchEvent(new Event('test:answer')));
	await expect(popup.getByRole('button', { name: 'Download English pack' })).toBeVisible();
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

test('translating a page ends when the reader opens another chapter in place', async ({
	context
}) => {
	const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const showImage = async (width: number) => {
		await page.evaluate(async (width) => {
			const image = new Image(width, 850);
			image.src = `/samples/ja/openmantra-tojime_no_siora-004.jpg?${width}`;
			await image.decode();
			document.body.replaceChildren(image);
			window.scrollTo({ top: 0, behavior: 'instant' });
		}, width);
		await page.mouse.move(200, 200);
		await page.mouse.move(210, 210);
	};
	const frame = (width: number) =>
		page.locator(`yomi-reader [data-yomi-frame][style*="width: ${width}px"]`);
	const expectUntouched = async (width: number) => {
		await expect(frame(width)).toHaveAttribute('data-yomi-frame', 'idle');
		await page.waitForTimeout(500);
		await expect(frame(width)).toHaveAttribute('data-yomi-frame', 'idle');
	};
	const expectStarted = (width: number) =>
		expect(frame(width)).toHaveAttribute('data-yomi-frame', /working|done|failed/);

	await showImage(600);
	await expectUntouched(600);
	await press(worker, 'translate-page');
	await expectStarted(600);
	await page.evaluate(() => history.replaceState({}, '', '?page=2'));
	await page.evaluate(() => (location.hash = 'page-2'));
	await showImage(610);
	await expectStarted(610);

	await page.evaluate(() => history.pushState({}, '', '?chapter=2'));
	await showImage(620);
	await expectUntouched(620);
	await press(worker, 'translate-page');
	await expectStarted(620);

	await page.evaluate(() =>
		window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
	);
	await showImage(630);
	await expectUntouched(630);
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
		const repeat = () => runCommand(worker, 'repeat-area');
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

	test('an area goes under pinned bars and is clipped by the scroller it was selected in', async ({
		context,
		extensionOrigin
	}) => {
		const page = await context.newPage();
		await page.goto(playground);
		await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
		await page.bringToFront();
		await page.evaluate(() => {
			const scroller = document.createElement('div');
			scroller.id = 'scroller';
			scroller.style.cssText =
				'position:absolute;left:100px;top:1000px;width:600px;height:500px;overflow:auto;z-index:1';
			for (const color of ['teal', 'olive', 'navy']) {
				const canvas = document.createElement('canvas');
				canvas.style.cssText = `display:block;width:500px;height:300px;margin-bottom:100px;background:${color}`;
				scroller.append(canvas);
			}
			document.body.append(scroller);
			window.scrollTo({ top: 850, behavior: 'instant' });
		});
		const worker = context
			.serviceWorkers()
			.find((worker) => worker.url().startsWith(extensionOrigin));
		if (!worker) throw new Error('Extension worker did not start');
		await runCommand(worker, 'select-area');
		const reader = page.locator('yomi-reader');
		await expect(reader.getByRole('application', { name: 'Area to translate' })).toBeVisible();
		const scroller = await page.locator('#scroller').boundingBox();
		if (!scroller) throw new Error('The scroller has no box');
		await page.mouse.move(scroller.x + 20, scroller.y + 200);
		await page.mouse.down();
		await page.mouse.move(scroller.x + 480, scroller.y + 490);
		await page.mouse.up();
		const area = reader.locator('[data-yomi-area]');
		const choice = area.getByText('Choose a translator');
		await expect(choice).toBeVisible();
		const top = async () => (await area.boundingBox())?.y;
		expect(await top()).toBeCloseTo(scroller.y + 200, 0);

		const scrollInside = (y: number) =>
			page.locator('#scroller').evaluate((element, y) => element.scrollTo(0, y), y);
		await scrollInside(100);
		await expect.poll(top).toBeCloseTo(scroller.y + 100, 0);
		await scrollInside(600);
		await expect(area).toHaveCount(0);
		await scrollInside(0);
		await expect.poll(top).toBeCloseTo(scroller.y + 200, 0);

		const bar = await page.locator('.filter-bar').boundingBox();
		if (!bar) throw new Error('The filters have no box');
		const barBottom = bar.y + bar.height;
		await page.evaluate(
			(y) => window.scrollBy({ top: y, behavior: 'instant' }),
			scroller.y + 200 - barBottom + 40
		);
		await expect.poll(top).toBeCloseTo(barBottom - 40, 0);
		const card = await choice.boundingBox();
		if (!card) throw new Error('The choice has no box');
		const topmostAt = (y: number) =>
			page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [
				card.x + card.width / 2,
				y
			] as const);
		await expect.poll(() => topmostAt(barBottom - 4)).not.toBe('YOMI-READER');
		expect(await topmostAt(barBottom + 4)).toBe('YOMI-READER');
	});

	test('repeating an area works in a fixed viewer that replaces its page', async ({
		context,
		extensionOrigin
	}) => {
		const page = await context.newPage();
		await page.goto(playground);
		await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
		await page.bringToFront();
		await page.evaluate(() => {
			const viewer = document.createElement('div');
			viewer.id = 'viewer';
			viewer.style.cssText = 'position:fixed;inset:0;background:black;z-index:100';
			viewer.innerHTML = '<canvas style="width:600px;height:600px;background:teal"></canvas>';
			document.body.append(viewer);
		});
		const worker = context
			.serviceWorkers()
			.find((worker) => worker.url().startsWith(extensionOrigin));
		if (!worker) throw new Error('Extension worker did not start');
		const repeat = () => runCommand(worker, 'repeat-area');
		const reader = page.locator('yomi-reader');
		await repeat();
		await expect(reader.getByRole('application', { name: 'Area to translate' })).toBeVisible();
		await page.mouse.move(50, 100);
		await page.mouse.down();
		await page.mouse.move(550, 550);
		await page.mouse.up();
		const area = reader.locator('[data-yomi-area]');
		await expect(area.getByText('Choose a translator')).toBeVisible();
		const selected = await area.boundingBox();

		await page.evaluate(async () => {
			const measured = async () => {
				window.dispatchEvent(new Event('resize'));
				for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
			};
			const viewer = document.querySelector('#viewer');
			if (!viewer) throw new Error('The viewer is missing');
			const next = viewer.cloneNode(true);
			viewer.remove();
			await measured();
			window.scrollBy({ top: 1200, behavior: 'instant' });
			await measured();
			document.body.append(next);
			await measured();
		});
		await expect(area.getByText('Choose a translator')).toBeVisible();
		expect(await area.boundingBox()).toEqual(selected);
		await area.evaluate((element) => element.setAttribute('data-before', ''));
		await repeat();
		await expect(reader.locator('[data-yomi-area]:not([data-before])')).toBeVisible();
		await expect(area.getByText('Choose a translator')).toBeVisible();
		await expect(reader.getByText('Scroll the area into view')).toHaveCount(0);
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
		await options.getByLabel('API key', { exact: true }).fill('test-key');
		await options.getByLabel('Model', { exact: true }).fill('test-model');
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
	await expect(settings.getByRole('radio', { name: 'Gemini Nano' })).toBeChecked();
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
	await expect(settings.getByText('Ready', { exact: true })).toBeVisible();
});

test('a reload keeps showing Chrome progress and each request cancels independently', async ({
	context,
	extensionOrigin
}) => {
	await context.addInitScript(() => {
		for (const name of ['LanguageModel', 'Translator']) {
			Object.defineProperty(window, name, {
				value: {
					availability: async () => {
						if (sessionStorage.getItem('failing-check') === name) {
							sessionStorage.removeItem('failing-check');
							throw new Error('Chrome did not answer');
						}
						return localStorage.getItem(name) ?? 'downloadable';
					},
					create: async ({
						monitor,
						signal
					}: {
						monitor: (target: EventTarget) => void;
						signal: AbortSignal;
					}) => {
						const joined = localStorage.getItem(name) === 'downloading';
						if (!navigator.userActivation.isActive && !joined)
							throw new DOMException('User activation required', 'NotAllowedError');
						localStorage.setItem(name, 'downloading');
						const target = new EventTarget();
						monitor(target);
						target.dispatchEvent(new ProgressEvent('downloadprogress', { loaded: 0.5, total: 1 }));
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
	const language = settings.getByLabel('Translate into');
	await settings.getByRole('button', { name: 'Download Gemini Nano' }).click();
	await expect(settings.getByText('50%', { exact: true })).toBeVisible();
	await settings.evaluate(() => sessionStorage.setItem('failing-check', 'LanguageModel'));
	await settings.reload();
	await expect(settings.getByText('Not available in this browser.')).toBeVisible();
	await settings.evaluate(() => window.dispatchEvent(new Event('focus')));
	await expect(settings.getByText('75%', { exact: true })).toBeVisible();
	const show = settings.getByRole('button', { name: 'Show Gemini Nano progress' });
	await expect(show).toHaveCount(0);
	await settings.getByRole('button', { name: 'Download English pack' }).click();
	await settings.getByRole('button', { name: 'Stop Gemini Nano download' }).click();
	await expect(show).toBeVisible();
	await expect(settings.getByText('50%', { exact: true })).toBeVisible();
	await expect(language).toBeDisabled();
	await settings.getByRole('button', { name: 'Stop English pack download' }).click();
	await expect(settings.getByRole('button', { name: 'Download English pack' })).toBeVisible();
	await expect(language).toBeEnabled();
	await settings.evaluate(() => localStorage.setItem('LanguageModel', 'available'));
	await expect(settings.getByText('Ready', { exact: true })).toBeVisible();
});

test('canceling a language pack holds for that pack alone', async ({
	context,
	extensionOrigin
}) => {
	await context.addInitScript(() => {
		Object.defineProperty(window, 'Translator', {
			value: {
				availability: async () => 'downloading',
				create: ({ signal }: { signal: AbortSignal }) =>
					new Promise((_, reject) => {
						signal.addEventListener('abort', () => reject(signal.reason));
					})
			}
		});
	});
	const settings = await context.newPage();
	await settings.goto(extensionOrigin + '/options.html');
	await settings.getByRole('button', { name: 'Stop English pack download' }).click();
	await expect(settings.getByRole('button', { name: 'Show English pack progress' })).toBeVisible();
	const translateInto = (targetLanguage: string): Promise<void> =>
		settings.evaluate(
			(targetLanguage) =>
				chrome.storage.local.set({ settings: { targetLanguage, onboarded: true } }),
			targetLanguage
		);
	await translateInto('es');
	await settings.getByRole('button', { name: 'Stop Spanish pack download' }).click();
	await expect(settings.getByRole('button', { name: 'Show Spanish pack progress' })).toBeVisible();
	await translateInto('en');
	await expect(settings.getByRole('button', { name: 'Show English pack progress' })).toBeVisible();
	await expect(settings.getByLabel('Translate into')).toBeEnabled();
});

test('a Chrome that needs a click to join a download offers Show progress', async ({
	context,
	extensionOrigin
}) => {
	await context.addInitScript(() => {
		Object.defineProperty(window, 'LanguageModel', {
			value: {
				availability: async () => 'downloading',
				create: async ({ monitor }: { monitor: (target: EventTarget) => void }) => {
					if (!navigator.userActivation.isActive)
						throw new DOMException('User activation required', 'NotAllowedError');
					const target = new EventTarget();
					monitor(target);
					target.dispatchEvent(new ProgressEvent('downloadprogress', { loaded: 0.5, total: 1 }));
					return new Promise(() => {});
				}
			}
		});
	});
	const settings = await context.newPage();
	await settings.goto(extensionOrigin + '/options.html');
	const show = settings.getByRole('button', { name: 'Show Gemini Nano progress' });
	await expect(show).toBeVisible();
	await expect(settings.getByText('User activation required')).toHaveCount(0);
	await show.click();
	await expect(settings.getByText('50%', { exact: true })).toBeVisible();
});

test('Settings links to each section and says when the translator is not ready', async ({
	context,
	extensionOrigin
}) => {
	await context.addInitScript(() => {
		Object.defineProperty(window, 'Translator', {
			value: { availability: async () => 'available' }
		});
	});
	const settings = await context.newPage();
	await settings.goto(`${extensionOrigin}/options.html`);
	const nav = settings.getByRole('navigation', { name: 'Settings' });
	await expect(settings.getByText('Ready', { exact: true })).toBeVisible();
	await expect(nav.getByText('Set up')).toHaveCount(0);
	await settings.getByRole('radio', { name: 'Your API key' }).click();
	await expect(nav.getByText('Set up')).toBeVisible();

	await nav.getByRole('link', { name: 'Storage' }).click();
	await expect(settings.getByRole('heading', { name: 'Storage', level: 1 })).toBeVisible();
	await expect(settings.getByText('0 pages')).toBeVisible();
	await settings.reload();
	await expect(settings.getByRole('heading', { name: 'Storage', level: 1 })).toBeVisible();
	await settings.goBack();
	await expect(settings.getByRole('heading', { name: 'Translation', level: 1 })).toBeVisible();

	await settings.setViewportSize({ width: 500, height: 800 });
	await expect(nav).toHaveCount(0);
	await settings.getByRole('button', { name: 'Toggle Sidebar' }).click();
	await nav.getByRole('link', { name: 'Shortcuts' }).click();
	await expect(settings.getByRole('heading', { name: 'Shortcuts', level: 1 })).toBeVisible();
	await expect(nav).toHaveCount(0);
});

test('clearing saved translations empties History and closes the question', async ({
	context,
	extensionOrigin
}) => {
	const settings = await context.newPage();
	await settings.goto(`${extensionOrigin}/options.html#history`);
	await expect(settings.getByRole('heading', { name: 'History', level: 1 })).toBeVisible();
	await settings.evaluate(async () => {
		const database = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('yomi');
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const transaction = database.transaction(['pages', 'series'], 'readwrite');
		const savedAt = Date.now() - 2 * 86400000;
		transaction.objectStore('series').put({ series: 'example', savedAt });
		transaction.objectStore('pages').put({
			imageKey: 'image',
			target: 'en',
			bubblesOnly: false,
			pageUrl: 'https://manga.example/chapter-1',
			pageTitle: 'Chapter 1',
			savedAt
		});
		await new Promise<void>((resolve, reject) => {
			transaction.oncomplete = () => resolve();
			transaction.onerror = () => reject(transaction.error);
		});
		database.close();
	});
	await settings.reload();
	await expect(settings.getByText('Chapter 1')).toBeVisible();
	await settings.evaluate(() => {
		Object.defineProperty(chrome.storage.local, 'set', {
			value: async () => {
				throw new Error('Rejected lifetime');
			}
		});
	});
	const lifetime = settings.getByRole('combobox', { name: 'Auto-delete translations' });
	const selectLifetime = async (value: 'day' | 'forever', saved = true) => {
		if (await lifetime.evaluate((element) => element instanceof HTMLSelectElement))
			await lifetime.selectOption(value);
		else {
			await lifetime.click();
			await settings
				.getByRole('option', { name: value === 'day' ? 'After one day' : 'Never' })
				.click();
		}
		if (saved)
			await expect
				.poll(() =>
					settings.evaluate(
						async () => (await chrome.storage.local.get('settings')).settings?.resultLifetime
					)
				)
				.toBe(value);
	};
	await selectLifetime('day', false);
	await expect(
		settings.getByText('Could not save the auto-delete setting. Try again.')
	).toBeVisible();
	await settings.reload();
	await expect(settings.getByText('Chapter 1')).toBeVisible();
	expect(
		await settings.evaluate(async () => {
			const db = await new Promise<IDBDatabase>((resolve) => {
				const request = indexedDB.open('yomi');
				request.onsuccess = () => resolve(request.result);
			});
			const count = db.transaction('series').objectStore('series').count();
			db.close();
			return new Promise<number>((resolve) => {
				count.onsuccess = () => resolve(count.result);
			});
		})
	).toBe(1);
	const now = Date.now();
	await settings.clock.setFixedTime(now - 2 * 86400000);
	await selectLifetime('day');
	await settings.reload();
	await expect(settings.getByText('Chapter 1')).toBeVisible();
	await settings.clock.setFixedTime(now);
	await selectLifetime('forever');
	await settings.reload();
	await expect(settings.getByText('Chapter 1')).toBeVisible();

	const nav = settings.getByRole('navigation', { name: 'Settings' });
	await nav.getByRole('link', { name: 'Storage' }).click();
	await settings.getByRole('button', { name: 'Clear saved translations' }).click();
	const question = settings.getByRole('alertdialog');
	await question.getByRole('button', { name: 'Clear' }).click();
	await expect(question).toHaveCount(0);
	await expect(settings.getByText('0 pages')).toBeVisible();
	await nav.getByRole('link', { name: 'History' }).click();
	await expect(settings.getByText('Chapter 1')).toHaveCount(0);
});

test('Settings follows a translator that changes outside its section', async ({
	context,
	extensionOrigin
}) => {
	await context.addInitScript(() => {
		Object.defineProperty(window, 'Translator', {
			value: { availability: async () => localStorage.getItem('language-pack') ?? 'downloadable' }
		});
		const deleted = new Set<string>();
		Object.defineProperty(caches, 'open', {
			value: async () => ({
				match: async (url: string) => (deleted.has(url) ? undefined : new Response()),
				delete: async (url: string) => deleted.add(url)
			})
		});
	});
	const settings = await context.newPage();
	await settings.goto(`${extensionOrigin}/options.html`);
	const nav = settings.getByRole('navigation', { name: 'Settings' });
	const ready = settings.getByText('Ready', { exact: true });
	const downloadPack = settings.getByRole('button', { name: 'Download English pack' });
	await expect(downloadPack).toBeVisible();
	await expect(ready).toHaveCount(1);
	await settings.evaluate(() => {
		localStorage.setItem('language-pack', 'available');
		window.dispatchEvent(new Event('focus'));
	});
	await expect(downloadPack).toHaveCount(0);
	await expect(ready).toHaveCount(2);

	await nav.getByRole('link', { name: 'Storage' }).click();
	await settings.getByRole('button', { name: 'Delete Qwen3 4B' }).click();
	await settings.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
	await nav.getByRole('link', { name: 'Translation' }).click();
	await expect(settings.getByRole('button', { name: 'Download Qwen3 4B' })).toBeVisible();
	await expect(ready).toHaveCount(1);
});

test('a language pack that fails to download keeps saying why', async ({
	context,
	extensionOrigin
}) => {
	await context.addInitScript(() => {
		Object.defineProperty(window, 'Translator', {
			value: {
				availability: async () => localStorage.getItem('language-pack') ?? 'downloadable',
				create: async () => {
					throw new Error('Not enough space');
				}
			}
		});
	});
	const settings = await context.newPage();
	await settings.goto(`${extensionOrigin}/options.html`);
	const download = settings.getByRole('button', { name: 'Download English pack' });
	const error = settings.getByText('Not enough space');
	await download.click();
	await expect(error).toBeVisible();
	await expect(download).toBeVisible();
	await settings.waitForTimeout(300);
	await expect(error).toBeVisible();
	await settings.evaluate(() => {
		localStorage.setItem('language-pack', 'available');
		window.dispatchEvent(new Event('focus'));
	});
	await expect(download).toHaveCount(0);
	await expect(error).toHaveCount(0);
});

test('the host page receives no input events from the glossary window', async ({
	context,
	extensionOrigin
}) => {
	const page = await context.newPage();
	await page.goto(playground);
	await expect(page.getByText('The Yomi extension runs on this page')).toBeVisible();
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await setWidth(image, 400);
	await image.hover();
	const imageKey = await image.evaluate((element) =>
		element instanceof HTMLImageElement ? element.currentSrc : ''
	);
	const settings = await context.newPage();
	await settings.goto(extensionOrigin + '/options.html');
	await expect(settings.getByText('No terms yet.')).toBeVisible();
	await saveTranslation(settings, { imageKey, pageUrl: page.url() });
	await page.bringToFront();
	await page.evaluate(() => {
		for (const event of ['beforeinput', 'input', 'keydown'])
			window.addEventListener(
				event,
				() => document.body.setAttribute('data-input-seen', event),
				true
			);
	});
	await image.hover();
	const reader = page.locator('yomi-reader');
	await reader.getByRole('button', { name: 'Translate', exact: true }).click();
	const addTerm = reader.getByRole('button', { name: 'Add a term' });
	const initial = context.waitForEvent('page');
	await addTerm.click();
	const first = await initial;
	await expect(first.getByRole('textbox', { name: 'Term', exact: true })).toBeVisible();
	const dismissed = first.waitForEvent('close');
	await settings.evaluate(() => chrome.storage.local.set({ settings: { translator: 'api' } }));
	await dismissed;
	await page.bringToFront();
	await image.hover();
	await expect(addTerm).toHaveCount(0);
	await settings.evaluate(() => chrome.storage.local.set({ settings: { translator: 'chrome' } }));
	await expect(addTerm).toHaveAttribute('aria-pressed', 'false');
	const opened = context.waitForEvent('page');
	await addTerm.click();
	const form = await opened;
	await expect(form).toHaveURL(new RegExp('^' + extensionOrigin + '/term.html#'));
	await expect(form.locator('html')).toHaveClass(/\bdark\b/);
	await form.getByRole('textbox', { name: 'Term', exact: true }).fill('相川');
	await form.getByRole('textbox', { name: 'Translation', exact: true }).pressSequentially('Haruka');
	await form.getByRole('textbox', { name: 'Note', exact: true }).fill('Private note');
	const closed = form.waitForEvent('close');
	await form.getByRole('button', { name: 'Save and translate' }).click();
	await closed;
	await expect(settings.getByText('相川 → Haruka', { exact: true })).toBeVisible();
	await expect(page.locator('body')).not.toHaveAttribute('data-input-seen');
	await expect(reader.locator('[data-yomi-frame="done"]')).toHaveCount(0);
});

test('a failed pause leaves the popup enabled', async ({ context, extensionOrigin }) => {
	const popup = await context.newPage();
	await popup.addInitScript(() => {
		Object.defineProperty(chrome.storage.local, 'set', {
			value: async () => {
				throw new Error('Storage unavailable');
			}
		});
	});
	await popup.goto(extensionOrigin + '/popup.html');
	const enabled = popup.getByRole('switch', { name: 'Enable Yomi' });
	await enabled.click();
	await expect(popup.getByText('Could not save. Try again.')).toBeVisible();
	await expect(enabled).toBeChecked();
	await expect(popup.getByText('Paused on every site')).toHaveCount(0);
});
