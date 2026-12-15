import { expect, test } from '@playwright/test';

test.use({ channel: 'chromium' });

test('selects a whole translated bubble and its original Japanese on the playground', async ({
	page
}) => {
	test.setTimeout(5 * 60_000);
	const translation = 'What an extraordinarily loooooooooooooooooooooooooooooooooooooong word!';
	await page.addInitScript((text) => {
		Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined });
		Object.defineProperty(window, 'Translator', {
			value: {
				availability: async () => 'available',
				create: async () => ({ translate: async () => text })
			}
		});
	}, translation);
	await page.goto('/playground');
	const selectable = page.getByRole('switch', { name: 'Selectable text' });
	await expect(selectable).not.toBeChecked();
	await selectable.click();
	const image = page.getByRole('img', { name: 'Tojime no Siora, p. 4', exact: true });
	await image.hover();
	await page.getByRole('button', { name: 'Translate', exact: true }).click();
	const original = page.getByRole('button', { name: 'Original', exact: true });
	await expect(original).toBeVisible({ timeout: 4 * 60_000 });
	const reader = page.locator('[data-yomi-frame="done"]');
	const translated = reader.locator('[data-yomi-translation]').first();
	await expect(translated.locator('span').nth(1)).toBeVisible();
	await translated.selectText();
	expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(translation);
	await original.click();
	const japanese = reader.locator('[data-yomi-source]').first();
	await expect(japanese.locator('span').first()).toHaveCSS('writing-mode', 'vertical-rl');
	await expect(japanese.locator('span').first()).toHaveCSS('user-select', 'text');
	await japanese.selectText({ force: true });
	expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
		'マフィア舐めんのも大概にしやがれ'
	);
	await page.getByRole('button', { name: 'Translation', exact: true }).click();
	await expect(translated).toHaveText(translation);
});
