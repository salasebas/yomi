import { expect, test as base, type Locator, type Page } from '@playwright/test';

const test = base.extend({
	context: async ({ context }, use) => {
		// Chromium for Testing cannot download Chrome's language packs, so a stand-in translator
		// prefixes each text. CI runners have no GPU, so the models run on the WASM path.
		await context.addInitScript(() => {
			Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined });
			Object.defineProperty(globalThis, 'Translator', {
				value: {
					availability: async () => 'available',
					create: async () => ({
						translate: async (text: string) => `EN ${text}`,
						destroy() {}
					})
				}
			});
		});
		await use(context);
	}
});

test.use({ channel: 'chromium' });

const sample = 'Tojime no Siora, p. 4';

function readerLayer(page: Page): Locator {
	return page.locator('[data-yomi-in-page]');
}

async function translateSample(page: Page): Promise<void> {
	await page.goto('/playground');
	await expect(page.getByRole('combobox', { name: 'Translator' })).toBeVisible();
	await page.getByRole('img', { name: sample, exact: true }).hover();
	await readerLayer(page).getByRole('button', { name: 'Translate', exact: true }).click();
	await expect(readerLayer(page).getByRole('button', { name: 'Original' })).toBeVisible({
		timeout: 5 * 60_000
	});
}

function translations(page: Page): Locator {
	return readerLayer(page).locator('[data-yomi-translations] li');
}

function bubbles(page: Page): Locator {
	return readerLayer(page).locator('[data-yomi-bubble]');
}

/** Sum of the overlay's alpha inside `box`, in display pixels relative to the overlay. */
async function overlayAlpha(
	page: Page,
	box: { x: number; y: number; width: number; height: number }
) {
	return readerLayer(page)
		.locator('canvas')
		.evaluate((canvas: HTMLCanvasElement, area) => {
			const context = canvas.getContext('2d');
			if (!context) throw new Error('No 2D context');
			const scale = canvas.width / canvas.getBoundingClientRect().width;
			const { data } = context.getImageData(
				Math.round(area.x * scale),
				Math.round(area.y * scale),
				Math.max(1, Math.round(area.width * scale)),
				Math.max(1, Math.round(area.height * scale))
			);
			let alpha = 0;
			for (let index = 3; index < data.length; index += 4) alpha += data[index] ?? 0;
			return alpha;
		}, box);
}

test('fixes bubbles by hand and keeps the fixes for the next visit', async ({ page }) => {
	test.setTimeout(10 * 60_000);
	page.setDefaultTimeout(30_000);
	await translateSample(page);
	const count = await translations(page).count();
	expect(count).toBeGreaterThan(2);

	await readerLayer(page).getByRole('button', { name: 'Edit bubbles' }).click();
	await expect(bubbles(page)).toHaveCount(count);
	const frame = await readerLayer(page).locator('[data-yomi-edit-layer]').boundingBox();
	if (!frame) throw new Error('The edit layer is not visible');

	await bubbles(page).first().dblclick();
	const field = readerLayer(page).getByRole('textbox', { name: 'Translation' });
	await field.fill('Fixed by hand');
	await field.press('Enter');
	await expect(translations(page).first()).toHaveText('Fixed by hand');

	const first = bubbles(page).first();
	const before = await first.boundingBox();
	if (!before) throw new Error('The first bubble is not visible');
	await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
	await page.mouse.down();
	await page.mouse.move(before.x + before.width / 2 - 40, before.y + before.height / 2 + 30, {
		steps: 5
	});
	await page.mouse.up();
	const moved = await first.boundingBox();
	expect(moved?.x).toBeCloseTo(before.x - 40, 0);
	expect(moved?.y).toBeCloseTo(before.y + 30, 0);
	await readerLayer(page).getByLabel('Text color', { exact: true }).fill('#ff0000');

	const removed = bubbles(page).nth(1);
	const removedBox = await removed.boundingBox();
	if (!removedBox) throw new Error('The second bubble is not visible');
	const removedArea = {
		x: removedBox.x - frame.x,
		y: removedBox.y - frame.y,
		width: removedBox.width,
		height: removedBox.height
	};
	expect(await overlayAlpha(page, removedArea)).toBeGreaterThan(0);
	const removedText = await translations(page).nth(1).textContent();
	await removed.click();
	await readerLayer(page).getByRole('button', { name: 'Remove bubble' }).click();
	await expect(bubbles(page)).toHaveCount(count - 1);
	await expect.poll(() => overlayAlpha(page, removedArea)).toBe(0);

	await readerLayer(page).getByRole('button', { name: 'Add a missed bubble' }).click();
	await page.mouse.move(removedBox.x, removedBox.y);
	await page.mouse.down();
	await page.mouse.move(removedBox.x + removedBox.width, removedBox.y + removedBox.height, {
		steps: 5
	});
	await page.mouse.up();
	await expect(bubbles(page)).toHaveCount(count, { timeout: 2 * 60_000 });
	await expect(translations(page).nth(1)).toHaveText(removedText ?? '');
	expect(await overlayAlpha(page, removedArea)).toBeGreaterThan(0);

	await bubbles(page).nth(2).click();
	const source = readerLayer(page).getByRole('textbox', { name: 'Original text' });
	await source.fill('テスト');
	await source.blur();
	await readerLayer(page).getByRole('button', { name: 'Translate bubble again' }).click();
	await expect(translations(page).nth(2)).toHaveText('EN テスト');
	await readerLayer(page).getByRole('button', { name: 'Done' }).click();
	const edited = await translations(page).allTextContents();

	await page.waitForTimeout(1000);
	await translateSample(page);
	await expect(translations(page)).toHaveText(edited);
	await readerLayer(page).getByRole('button', { name: 'Edit bubbles' }).click();
	const reloaded = await bubbles(page).first().boundingBox();
	expect(reloaded?.x).toBeCloseTo(moved?.x ?? NaN, 0);
	await bubbles(page).first().click();
	await expect(readerLayer(page).getByLabel('Text color', { exact: true })).toHaveValue('#ff0000');
	await readerLayer(page).getByRole('button', { name: 'Translate again' }).click();
	await expect(readerLayer(page).getByText('Discard your edits?')).toBeVisible();
	await readerLayer(page).getByRole('button', { name: 'Keep edits' }).click();
	await expect(readerLayer(page).getByText('Discard your edits?')).toBeHidden();
	await expect(translations(page)).toHaveText(edited);

	await readerLayer(page).getByRole('button', { name: 'Done' }).click();
	const translateAgainInto = async (language: string) => {
		await page.getByRole('combobox', { name: 'Translate into', exact: true }).click();
		await page.getByRole('option', { name: language, exact: true }).click();
		const image = page.getByRole('img', { name: sample, exact: true });
		await image.evaluate((element) =>
			window.scrollBy({ top: element.getBoundingClientRect().top - 200, behavior: 'instant' })
		);
		await image.hover({ position: { x: 100, y: 200 } });
		await readerLayer(page).getByRole('button', { name: 'Translate again' }).click();
	};
	await translateAgainInto('Spanish');
	await readerLayer(page).getByRole('button', { name: 'Discard and translate' }).click();
	await expect(translations(page)).toHaveCount(count, { timeout: 2 * 60_000 });
	await expect(translations(page).filter({ hasText: 'Fixed by hand' })).toHaveCount(0);
	await expect(readerLayer(page).getByRole('button', { name: 'Original' })).toBeVisible({
		timeout: 2 * 60_000
	});
	await translateAgainInto('English');
	await expect(readerLayer(page).getByText('Discard your edits?')).toBeVisible({
		timeout: 2 * 60_000
	});
	await expect(translations(page)).toHaveText(edited);
});
