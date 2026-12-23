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
				window.dispatchEvent(new CustomEvent('test:run', { detail: request }));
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
		result: { kind: 'translate-page', page: { ...size, regions: [region] }, patches: [] }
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
	const region = { kind: 'free', texts: [box], source: '\u732b', translation: 'A cat' };
	await report(page, {
		kind: 'done',
		result: {
			kind: 'translate-page',
			page: { width: 1000, height: 1400, regions: [region] },
			patches: []
		}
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
	await page.getByRole('button', { name: 'Download translation' }).click();
	const shown = await image.boundingBox();
	expect(await composed).toMatchObject({
		lettering: { fonts: { en: 'bangers' }, uppercase: true, outline: 'thick' },
		targetLanguage: 'en',
		scale: expect.closeTo((shown?.width ?? 0) / 1000, 2)
	});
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

test('only a user action saves a glossary term and retranslates the image', async ({ page }) => {
	await page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true }).hover();
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	await expect(page.locator('[data-yomi-frame="working"]')).toBeAttached();
	const box = { x1: 100, y1: 100, x2: 300, y2: 300 };
	const region = { kind: 'free', texts: [box], source: '猫', translation: 'Cat' };
	await report(page, {
		kind: 'done',
		result: {
			kind: 'translate-page',
			page: { width: 1000, height: 1400, regions: [region] },
			patches: []
		}
	});
	await page.getByRole('button', { name: 'Add a term' }).click();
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

/** The first message of `kind` the reader sends its worker from now on. */
function nextMessage(page: Page, kind: 'compose' | 'run'): Promise<unknown> {
	return page.evaluate(
		(name) =>
			new Promise<unknown>((resolve) =>
				window.addEventListener(
					name,
					(event) => resolve(event instanceof CustomEvent && event.detail),
					{ once: true }
				)
			),
		`test:${kind}`
	);
}

test('edits stay out of the page, reach the saved page and the download, and go only when the user agrees', async ({
	page
}) => {
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await image.hover();
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	await expect(page.locator('[data-yomi-frame="working"]')).toBeAttached();
	const box = { x1: 100, y1: 300, x2: 300, y2: 500 };
	const region = { kind: 'free', texts: [box], source: '猫', translation: 'Cat' };
	await report(page, {
		kind: 'done',
		result: {
			kind: 'translate-page',
			page: { width: 1000, height: 1400, regions: [region] },
			patches: []
		}
	});
	const frame = page.locator('[data-yomi-frame]');
	await page.evaluate(() =>
		document.addEventListener('keydown', ({ key }) => {
			document.body.dataset.keys = `${document.body.dataset.keys ?? ''} ${key}`;
		})
	);

	await frame.getByRole('button', { name: 'Edit bubbles' }).click();
	await page.keyboard.press('ArrowRight');
	const bubble = frame.locator('[data-yomi-bubble]');
	await bubble.click();
	await bubble.press('ArrowRight');
	await bubble.press('Enter');
	const field = frame.getByRole('textbox', { name: 'Translation' });
	await field.fill('');
	await field.press('Shift+KeyK');
	await field.pressSequentially('itty');
	const saved = nextMessage(page, 'run');
	await field.press('Enter');
	const edited = { page: { regions: [{ source: '猫', translation: 'Kitty' }] } };
	expect(await saved).toMatchObject({ job: { kind: 'save-page', ...edited } });
	await expect(bubble).toBeFocused();
	await page.keyboard.press('ArrowRight');
	expect(await page.locator('body').getAttribute('data-keys')).toBeNull();

	await frame.getByRole('button', { name: 'Done' }).click();
	await hoverBelowStickyBars(image);
	const composed = nextMessage(page, 'compose');
	await frame.getByRole('button', { name: 'Download translation' }).click();
	expect(await composed).toMatchObject({ request: edited });

	await frame.getByRole('button', { name: 'Translate again' }).click();
	await expect(frame.getByText('Discard your edits?')).toBeVisible();
	await expect(page.locator('[data-yomi-frame="done"]')).toBeAttached();
	await frame.getByRole('button', { name: 'Discard and translate' }).click();
	await expect(page.locator('[data-yomi-frame="working"]')).toBeAttached();
});

const REGION = {
	kind: 'free',
	texts: [{ x1: 100, y1: 300, x2: 300, y2: 500 }],
	source: '猫',
	translation: 'Cat'
};

async function finishTranslation(page: Page, translation: string, edited: boolean): Promise<void> {
	await report(page, {
		kind: 'done',
		result: {
			kind: 'translate-page',
			page: { width: 1000, height: 1400, regions: [{ ...REGION, translation }] },
			patches: [],
			edited
		}
	});
}

async function translateFirstImage(page: Page, edited = false): Promise<Locator> {
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await hoverBelowStickyBars(image);
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	await expect(page.locator('[data-yomi-frame="working"]')).toBeAttached();
	await finishTranslation(page, 'Cat', edited);
	return page.locator('[data-yomi-frame]');
}

test('translating again asks before it discards saved edits that are not on screen', async ({
	page
}) => {
	const frame = await translateFirstImage(page);
	const refresh = nextMessage(page, 'run');
	await frame.getByRole('button', { name: 'Translate again' }).click();
	expect(await refresh).toMatchObject({ job: { kind: 'translate-page', cache: 'refresh' } });

	await finishTranslation(page, 'Kitty', true);
	await expect(frame.getByText('Discard your edits?')).toBeVisible();
	const replace = nextMessage(page, 'run');
	await frame.getByRole('button', { name: 'Discard and translate' }).click();
	expect(await replace).toMatchObject({ job: { kind: 'translate-page', cache: 'replace' } });
});

test('discarding edits never discards the ones saved in another language', async ({ page }) => {
	const frame = await translateFirstImage(page, true);
	await page.getByRole('combobox', { name: 'Translate into', exact: true }).click();
	await page.getByRole('option', { name: 'Spanish', exact: true }).click();
	await hoverBelowStickyBars(page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true }));
	await frame.getByRole('button', { name: 'Translate again' }).click();
	const job = nextMessage(page, 'run');
	await frame.getByRole('button', { name: 'Discard and translate' }).click();
	expect(await job).toMatchObject({ job: { targetLanguage: 'es', cache: 'refresh' } });
});

test('edits saved in a language chosen while the job waits its turn stay', async ({ page }) => {
	const frame = await translateFirstImage(page, true);
	const other = page.getByRole('img', { name: 'Balloon Dream, p. 9', exact: true });
	await hoverBelowStickyBars(other);
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	await expect(page.locator('[data-yomi-frame="working"]')).toHaveCount(1);
	await hoverBelowStickyBars(page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true }));
	await frame.getByRole('button', { name: 'Translate again' }).click();
	await frame.getByRole('button', { name: 'Discard and translate' }).click();
	await expect(page.locator('[data-yomi-frame="working"]')).toHaveCount(2);
	await page.getByRole('combobox', { name: 'Translate into', exact: true }).click();
	await page.getByRole('option', { name: 'Spanish', exact: true }).click();
	const job = nextMessage(page, 'run');
	await report(page, { kind: 'failed', error: { code: 'failed', message: 'Stop' } });
	expect(await job).toMatchObject({ job: { targetLanguage: 'es', cache: 'refresh' } });
});

test('the tools stay with their bubble while the page scrolls, and removing a bubble does not scroll the page', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 500 });
	const frame = await translateFirstImage(page);
	await frame.getByRole('button', { name: 'Edit bubbles' }).click();
	const bubble = frame.locator('[data-yomi-bubble]');
	await bubble.click();
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	const panel = frame.getByRole('group', { name: 'Selected bubble' });
	await expect(panel).toBeInViewport({ ratio: 0.99 });
	const distance = async () => {
		const [tools, selected] = [await panel.boundingBox(), await bubble.boundingBox()];
		return (tools?.y ?? NaN) - (selected?.y ?? NaN);
	};
	const opened = await distance();
	for (const top of [100, -150, 150]) {
		await image.evaluate(
			(element, target) =>
				window.scrollBy({
					top: element.getBoundingClientRect().top - target,
					behavior: 'instant'
				}),
			top
		);
		await page.evaluate(
			() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
		);
		expect(await distance()).toBeCloseTo(opened, 0);
	}
	const before = await page.evaluate(() => window.scrollY);
	await bubble.press('Delete');
	await expect(bubble).toHaveCount(0);
	expect(await page.evaluate(() => window.scrollY)).toBe(before);
	await expect(frame.locator('[data-yomi-edit-layer]')).toBeFocused();
});

test('the bubble tools and the term form each close with their button', async ({ page }) => {
	const frame = await translateFirstImage(page);
	const close = frame.getByRole('button', { name: 'Close', exact: true });
	await frame.getByRole('button', { name: 'Add a term' }).click();
	await expect(frame.getByRole('button', { name: 'Save and translate' })).toBeVisible();
	await close.click();
	await expect(frame.getByRole('button', { name: 'Save and translate' })).toHaveCount(0);

	await hoverBelowStickyBars(page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true }));
	await frame.getByRole('button', { name: 'Edit bubbles' }).click();
	const bubble = frame.locator('[data-yomi-bubble]');
	const panel = frame.getByRole('group', { name: 'Selected bubble' });
	await bubble.click();
	await close.click();
	await expect(panel).toHaveCount(0);
	await expect(frame.locator('[data-yomi-edit-layer]')).toBeFocused();
	await bubble.click();
	await expect(panel).toBeVisible();
});

test('each icon of the editor says what it does under the pointer', async ({ page }) => {
	const frame = await translateFirstImage(page);
	await frame.getByRole('button', { name: 'Edit bubbles' }).click();
	await frame.locator('[data-yomi-bubble]').click();
	for (const [button, hint] of [
		['Send to back', 'Send behind the other bubbles'],
		['Add a missed bubble', 'Draw a box over text Yomi missed']
	] as const) {
		await frame.getByRole('button', { name: button }).hover();
		await expect(
			frame.locator('[data-slot=tooltip-content]').filter({ hasText: hint })
		).toBeVisible();
	}
});

test('the tools stay over a header above the image, and the progress goes back over it', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 560 });
	const frame = await translateFirstImage(page);
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await frame.getByRole('button', { name: 'Edit bubbles' }).click();
	await frame.locator('[data-yomi-bubble]').click();
	const reachable = (button: Locator) =>
		button.evaluate((element) => {
			const { x, y, width, height } = element.getBoundingClientRect();
			return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
		});
	const done = frame.getByRole('button', { name: 'Done' });
	await expect.poll(async () => (await done.boundingBox())?.y).toBeLessThan(56);
	expect(await reachable(done)).toBe(true);

	await frame.getByRole('button', { name: 'Translate bubble again' }).click();
	await expect(frame.locator('[data-yomi-edit-layer]')).toBeFocused();
	await report(page, {
		kind: 'done',
		result: { kind: 'translate-bubble', translation: 'Kitty' }
	});
	await frame.getByRole('button', { name: 'Translate again', exact: true }).click();
	await frame.getByRole('button', { name: 'Keep edits' }).click();
	await expect(frame.locator('[data-yomi-edit-layer]')).toBeFocused();
	await frame.getByRole('button', { name: 'Translate again', exact: true }).click();
	await frame.getByRole('button', { name: 'Discard and translate', exact: true }).click();
	const progress = await frame.getByRole('button', { name: 'Waiting' }).boundingBox();
	const shown = await image.boundingBox();
	if (!progress || !shown) throw new Error('The progress does not show');
	expect(progress.x + progress.width).toBeCloseTo(shown.x + shown.width - 8, 0);
	expect(progress.y).toBeCloseTo(shown.y + 8, 0);
});

test('copying again clears a failed copy, and no other error', async ({ page }) => {
	const frame = await translateFirstImage(page);
	await frame.getByRole('button', { name: 'Edit bubbles' }).click();
	const bubble = frame.locator('[data-yomi-bubble]');
	await bubble.click();
	const answerCopies = (works: boolean) =>
		page.evaluate((copies) => {
			navigator.clipboard.writeText = async () => {
				if (!copies) throw new Error('Not focused');
			};
		}, works);
	const copy = frame.getByRole('button', { name: 'Copy translation' });
	await answerCopies(false);
	await copy.click();
	await expect(frame.getByText('Could not copy the text: Not focused')).toBeVisible();
	await answerCopies(true);
	await copy.click();
	await expect(frame.getByText('Could not copy the text')).toHaveCount(0);

	const saving = nextMessage(page, 'run');
	await bubble.press('ArrowRight');
	await saving;
	await report(page, { kind: 'failed', error: { code: 'failed', message: 'Disk full' } });
	await expect(frame.getByText('Could not save your edits: Disk full')).toBeVisible();
	await copy.click();
	await expect(frame.getByText('Could not save your edits: Disk full')).toBeVisible();
});

test('a background turned off and on keeps the color of its own bubble', async ({ page }) => {
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await hoverBelowStickyBars(image);
	await expect(page.locator('[data-yomi-frame="idle"]')).toBeAttached();
	await page.keyboard.press('Alt+Shift+KeyM');
	const lower = { ...REGION, texts: [{ x1: 100, y1: 700, x2: 300, y2: 900 }] };
	await report(page, {
		kind: 'done',
		result: {
			kind: 'translate-page',
			page: { width: 1000, height: 1400, regions: [REGION, lower] },
			patches: []
		}
	});
	const frame = page.locator('[data-yomi-frame]');
	await frame.getByRole('button', { name: 'Edit bubbles' }).click();
	const background = frame.getByRole('switch', { name: 'Background' });
	const color = frame.getByLabel('Background color', { exact: true });
	const bubbles = frame.locator('[data-yomi-bubble]');
	await bubbles.nth(0).click();
	await background.click();
	await color.fill('#ff0000');
	await background.click();
	await bubbles.nth(1).click();
	await background.click();
	await expect(color).toHaveValue('#ffffff');
	await bubbles.nth(0).click();
	await background.click();
	await expect(color).toHaveValue('#ff0000');
});

for (const [place, viewport] of [
	['beside', { width: 1440, height: 700 }],
	['over', { width: 390, height: 700 }]
] as const) {
	test(`the tools ${place} the image stay within reach on a page that does not scroll`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
		await image.evaluate((element) => {
			window.scrollBy({
				top: element.getBoundingClientRect().bottom - window.innerHeight + 20,
				behavior: 'instant'
			});
			document.documentElement.style.overflow = 'hidden';
		});
		const frame = await translateFirstImage(page);
		await frame.getByRole('button', { name: 'Edit bubbles' }).click();
		const bubble = frame.locator('[data-yomi-bubble]');
		await bubble.press('Shift+ArrowDown');
		for (let step = 0; step < 24; step++) await bubble.press('Shift+ArrowDown');
		await bubble.press('Enter');
		await expect(frame.getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 });
		const panel = frame.getByRole('group', { name: 'Selected bubble' });
		await expect(panel).toBeInViewport({ ratio: 0.99 });
		await frame.getByRole('switch', { name: 'Background' }).click();
		await expect(frame.getByLabel('Background color', { exact: true })).toBeEnabled();

		for (let step = 0; step < 80; step++) await bubble.press('Shift+ArrowUp');
		await expect(frame.getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 });
		await expect(panel).toBeInViewport({ ratio: 0.99 });
	});
}

test('a bubble translated again and one retyped meanwhile keep the newer text', async ({
	page
}) => {
	const frame = await translateFirstImage(page);
	await frame.getByRole('button', { name: 'Edit bubbles' }).click();
	const bubble = frame.locator('[data-yomi-bubble]');
	await bubble.click();
	const again = frame.getByRole('button', { name: 'Translate bubble again' });
	const field = frame.getByRole('textbox', { name: 'Translation' });
	const answer = (translation: string) =>
		report(page, { kind: 'done', result: { kind: 'translate-bubble', translation } });

	await again.click();
	await bubble.press('Enter');
	await expect(field).toHaveValue('Cat');
	await answer('Kitty');
	await expect(again).toBeEnabled();
	await field.press('Enter');
	await expect(bubble).toHaveAccessibleName('Bubble 1: Kitty');

	await again.click();
	await bubble.press('Enter');
	await field.fill('Tomcat');
	await field.press('Enter');
	await answer('Feline');
	await expect(again).toBeEnabled();
	await expect(bubble).toHaveAccessibleName('Bubble 1: Tomcat');
});

test('text still open when the page closes is saved', async ({ page }) => {
	const frame = await translateFirstImage(page);
	await frame.getByRole('button', { name: 'Edit bubbles' }).click();
	const bubble = frame.locator('[data-yomi-bubble]');
	await bubble.click();
	await bubble.press('Enter');
	await frame.getByRole('textbox', { name: 'Translation' }).fill('Kitty');
	const saved = nextMessage(page, 'run');
	await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
	expect(await saved).toMatchObject({
		job: { kind: 'save-page', page: { regions: [{ translation: 'Kitty' }] } }
	});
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
