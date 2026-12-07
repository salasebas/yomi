import {
	chromium,
	expect,
	test as base,
	type BrowserContext,
	type Locator
} from '@playwright/test';
import { fileURLToPath } from 'node:url';

const extension = fileURLToPath(new URL('../.output/chrome-mv3', import.meta.url));
const playground = 'http://localhost:4321/playground';

const test = base.extend<{ context: BrowserContext }>({
	context: async ({ headless }, use) => {
		const context = await chromium.launchPersistentContext('', {
			channel: 'chromium',
			headless,
			args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
		});
		try {
			await use(context);
		} finally {
			await context.close();
		}
	}
});

/**
 * Chromium for Testing cannot download Chrome's language packs, so the offscreen document gets a
 * stand-in translator that prefixes each text. Playwright reaches that document only through CDP.
 */
async function fakeTranslatorInOffscreen(context: BrowserContext): Promise<void> {
	const browser = context.browser();
	if (!browser) throw new Error('No browser');
	const session = await browser.newBrowserCDPSession();
	await expect
		.poll(async () => {
			const { targetInfos } = await session.send('Target.getTargets');
			return targetInfos.some((target) => target.url.endsWith('/offscreen.html'));
		})
		.toBe(true);
	const { targetInfos } = await session.send('Target.getTargets');
	const offscreen = targetInfos.find((target) => target.url.endsWith('/offscreen.html'));
	if (!offscreen) throw new Error('No offscreen document');
	const { sessionId } = await session.send('Target.attachToTarget', {
		targetId: offscreen.targetId,
		flatten: false
	});
	const expression = `Object.defineProperty(globalThis, 'Translator', {
		configurable: true,
		value: {
			availability: async () => 'available',
			create: async () => ({ translate: async (text) => 'EN ' + text, destroy() {} })
		}
	})`;
	await session.send('Target.sendMessageToTarget', {
		sessionId,
		message: JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression } })
	});
}

test('edits made in a tab are saved by the extension and shown on the next visit', async ({
	context
}) => {
	test.setTimeout(5 * 60_000);
	const page = await context.newPage();
	const reader: Locator = page.locator('yomi-reader');
	const sample = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await page.goto(playground);
	await sample.hover();
	await reader.getByRole('button', { name: 'Translate', exact: true }).click();
	await expect(reader.getByText('Could not translate')).toBeVisible({ timeout: 60_000 });
	await fakeTranslatorInOffscreen(context);
	await reader.getByRole('button', { name: 'Try again' }).click();
	await expect(reader.getByRole('button', { name: 'Original' })).toBeVisible({
		timeout: 4 * 60_000
	});

	await reader.getByRole('button', { name: 'Edit bubbles' }).click();
	const bubbles = reader.locator('[data-yomi-bubble]');
	const count = await bubbles.count();
	await bubbles.first().dblclick();
	const field = reader.getByRole('textbox', { name: 'Translation' });
	await field.fill('Fixed in the extension');
	await field.press('Enter');
	await bubbles.nth(1).click();
	await reader.getByRole('button', { name: 'Remove bubble' }).click();
	await expect(bubbles).toHaveCount(count - 1);
	const translations = reader.locator('[data-yomi-translations] li');
	await bubbles.nth(1).click();
	const source = reader.getByRole('textbox', { name: 'Japanese' });
	await source.fill('テスト');
	await source.blur();
	await reader.getByRole('button', { name: 'Translate bubble again' }).click();
	await expect(translations.nth(1)).toHaveText('EN テスト');
	const edited = await translations.allTextContents();
	expect(edited[0]).toBe('Fixed in the extension');

	await page.waitForTimeout(1000);
	await page.reload();
	await sample.hover();
	await reader.getByRole('button', { name: 'Translate', exact: true }).click();
	await expect(reader.getByRole('button', { name: 'Original' })).toBeVisible({ timeout: 60_000 });
	await expect(translations).toHaveText(edited);
});

test('the reader lines up with each image and takes its clicks on a page that offsets <html>', async ({
	context
}) => {
	const page = await context.newPage();
	const reader = page.locator('yomi-reader');
	const sample = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await page.goto(playground);
	await page.addStyleTag({ content: 'html { margin-top: 32px; }' });
	await sample.hover();
	const translate = reader.getByRole('button', { name: 'Translate', exact: true });
	await expect(translate).toBeVisible();
	const image = await sample.boundingBox();
	const frame = await reader.locator('[data-yomi-frame]').boundingBox();
	expect(frame?.x).toBeCloseTo(image?.x ?? NaN, 0);
	expect(frame?.y).toBeCloseTo(image?.y ?? NaN, 0);
	await translate.click();
	await expect(translate).toBeHidden();
});
