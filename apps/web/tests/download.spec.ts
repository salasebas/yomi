import { chromium, expect, test as base, type Locator, type Page } from '@playwright/test';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

const profile = fileURLToPath(new URL('../node_modules/.cache/download-profile', import.meta.url));
const downloadPage = `/@fs${fileURLToPath(new URL('./download.html', import.meta.url))}`;

/** What the stand-in for Chrome's translator returns for every bubble. */
const TRANSLATION = 'Where did everyone go?';

const test = base.extend({
	context: async ({ headless }, use) => {
		const context = await chromium.launchPersistentContext(profile, {
			channel: 'chromium',
			headless,
			viewport: { width: 1000, height: 1300 },
			deviceScaleFactor: 1
		});
		await context.addInitScript(
			({ translation }) => {
				Object.defineProperty(globalThis, 'Translator', {
					value: {
						availability: async () => 'available',
						create: async () => ({ translate: async () => translation, destroy() {} })
					}
				});
			},
			{ translation: TRANSLATION }
		);
		try {
			await use(context);
		} finally {
			await context.close();
		}
	}
});

async function translate(page: Page, image: Locator): Promise<void> {
	await image.hover();
	await page.getByRole('button', { name: 'Translate', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Original' })).toBeVisible({
		timeout: 10 * 60_000
	});
}

/**
 * Counts the pixels where `png` differs from `image` with its overlay canvas drawn on top, and
 * from `image` alone. The image shows at its natural size and the device pixel ratio is 1, so the
 * overlay's backing store has the image's resolution.
 */
function compareWithOverlay(image: Locator, png: Buffer) {
	return image.evaluate(async (element, base64) => {
		if (!(element instanceof HTMLImageElement)) throw new Error('Not an image');
		const rect = element.getBoundingClientRect();
		const overlay = [...document.querySelectorAll('canvas')].find((canvas) => {
			const box = canvas.getBoundingClientRect();
			return Math.abs(box.top - rect.top) < 1 && Math.abs(box.left - rect.left) < 1;
		});
		if (!overlay) throw new Error('No overlay over the image');
		const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
		const downloaded = await createImageBitmap(new Blob([bytes]));
		const { naturalWidth: width, naturalHeight: height } = element;
		const pixels = (draw: (context: CanvasRenderingContext2D) => void) => {
			const canvas = document.createElement('canvas');
			canvas.width = width;
			canvas.height = height;
			const context = canvas.getContext('2d');
			if (!context) throw new Error('2D canvas is unavailable');
			draw(context);
			return context.getImageData(0, 0, width, height).data;
		};
		const original = pixels((context) => context.drawImage(element, 0, 0));
		const shown = pixels((context) => {
			context.drawImage(element, 0, 0);
			context.drawImage(overlay, 0, 0, width, height);
		});
		const result = pixels((context) => context.drawImage(downloaded, 0, 0));
		const differing = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
			let count = 0;
			for (let index = 0; index < a.length; index += 4) {
				const delta = Math.max(
					Math.abs(a[index]! - b[index]!),
					Math.abs(a[index + 1]! - b[index + 1]!),
					Math.abs(a[index + 2]! - b[index + 2]!)
				);
				if (delta > 8) count += 1;
			}
			return count;
		};
		return {
			size: { width: downloaded.width, height: downloaded.height },
			natural: { width, height },
			pixels: width * height,
			fromOverlay: differing(result, shown),
			fromOriginal: differing(result, original),
			overlayStore: { width: overlay.width, height: overlay.height }
		};
	}, png.toString('base64'));
}

test('downloads a translated page as the overlay shows it, and every page as a ZIP in reading order', async ({
	page
}) => {
	test.setTimeout(15 * 60_000);
	await page.goto(downloadPage);
	await expect(page.getByRole('status')).toHaveText('Ready');
	const first = page.getByRole('img', { name: 'Tojime no Siora, p. 4' });
	const second = page.getByRole('img', { name: 'Balloon Dream, p. 9' });

	await translate(page, second);
	await translate(page, first);

	const download = page.getByRole('button', { name: 'Download', exact: true });
	const disabledAfterScriptedClick = await download.evaluate(async (button) => {
		if (!(button instanceof HTMLButtonElement)) throw new Error('Missing download button');
		button.click();
		await Promise.resolve();
		return button.disabled;
	});
	expect(disabledAfterScriptedClick).toBe(false);

	const [single] = await Promise.all([page.waitForEvent('download'), download.click()]);
	expect(single.suggestedFilename()).toBe('openmantra-tojime_no_siora-004-translated.png');
	const png = await readFile(await single.path());
	const comparison = await compareWithOverlay(first, png);
	expect(comparison.overlayStore).toEqual(comparison.natural);
	expect(comparison.size).toEqual(comparison.natural);
	expect(comparison.fromOriginal).toBeGreaterThan(comparison.pixels * 0.01);
	expect(comparison.fromOverlay).toBeLessThan(comparison.pixels * 0.001);

	await page.mouse.move(0, 0);
	await expect(download).toBeHidden();
	await second.evaluate((image) => image.setAttribute('width', '180'));
	await second.hover();
	await page.getByRole('button', { name: 'More actions' }).click();
	const [narrow] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('menuitem', { name: 'Download' }).click()
	]);
	const secondPng = await readFile(await narrow.path());
	await page.mouse.move(0, 0);
	await second.evaluate((image) => (image.style.display = 'none'));
	await expect(page.locator('[data-yomi-frame]')).toHaveCount(1);

	const [archive] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: 'Download all and retranslate the second page' }).click()
	]);
	expect(archive.suggestedFilename()).toBe('Download test.zip');
	const zip = await archive.path();
	const { stdout: listing } = await run('unzip', ['-Z1', zip]);
	expect(listing.trim().split('\n')).toEqual([
		'1-openmantra-tojime_no_siora-004.png',
		'2-openmantra-balloon_dream-009.png'
	]);
	const entry = async (name: string) => {
		const { stdout } = await run('unzip', ['-p', zip, name], {
			encoding: 'buffer',
			maxBuffer: 64 * 1024 * 1024
		});
		return stdout;
	};
	expect((await entry('1-openmantra-tojime_no_siora-004.png')).equals(png)).toBe(true);
	expect((await entry('2-openmantra-balloon_dream-009.png')).equals(secondPng)).toBe(true);
});
