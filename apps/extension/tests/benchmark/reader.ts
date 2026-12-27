import { chromium, expect, type CDPSession, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import type { Command } from './offscreen';

export async function send(control: Page, command: Command): Promise<unknown> {
	return control.evaluate((request) => chrome.runtime.sendMessage(request), command);
}

const profile = resolve('node_modules/.cache/benchmark-profile');
export async function inChrome<T>(
	run: (control: Page, session: CDPSession, version: string) => Promise<T>
) {
	const context = await chromium.launchPersistentContext(profile, {
		channel: 'chrome',
		headless: true,
		ignoreDefaultArgs: true,
		viewport: { width: 1280, height: 3600 },
		args: [
			'--headless=new',
			'--no-first-run',
			'--no-default-browser-check',
			'--disable-sync',
			'--use-mock-keychain',
			'--remote-debugging-pipe',
			'--enable-unsafe-extension-debugging',
			'--user-data-dir=' + profile,
			'about:blank'
		]
	});
	try {
		const browser = context.browser();
		if (!browser) throw new Error('No browser session');
		const session = await browser.newBrowserCDPSession();
		const { id } = await session.send('Extensions.loadUnpacked', {
			path: resolve('.output/chrome-mv3-benchmark')
		});
		const control = await context.newPage();
		await control.goto(`chrome-extension://${id}/options.html`);
		await control.evaluate(() => chrome.runtime.sendMessage({ type: 'ensure-offscreen' }));
		await expect.poll(() => send(control, { kind: 'begin', clearPages: true })).toBe(true);
		return await run(control, session, browser.version());
	} finally {
		await context.close();
	}
}

export async function openImage(page: Page, image: string, append = false) {
	if (append) {
		await page.evaluate((src) => {
			const next = new Image();
			next.alt = 'Manga';
			next.src = src;
			document.body.append(next);
			next.scrollIntoView();
		}, image);
	} else {
		const url = 'https://reader.test/manga/1';
		await page.route(
			url,
			(route) =>
				route.fulfill({
					contentType: 'text/html',
					body: `<!doctype html><title>Manga</title><img alt="Manga" src="${image}">`
				}),
			{ times: 1 }
		);
		await page.goto(url);
	}
	const picture = page.getByRole('img', { name: 'Manga' }).last();
	await picture.evaluate((image: HTMLImageElement) => image.decode());
	await picture.hover();
	const button = page
		.locator('yomi-reader')
		.getByRole('button', { name: 'Translate', exact: true });
	await expect(button).toBeVisible();
	const timing = await button.evaluateHandle((button) => {
		const frame = button.closest('[data-yomi-frame]');
		if (!frame) throw new Error('Missing reader');
		const { promise, resolve, reject } = Promise.withResolvers<{
			firstMs: number | undefined;
			totalMs: number;
			drawn: number;
		}>();
		button.addEventListener(
			'click',
			() => {
				const start = performance.now();
				let firstMs: number | undefined;
				const observer = new MutationObserver((mutations) => {
					const state = frame.getAttribute('data-yomi-frame');
					const canvas = frame.querySelector('canvas');
					const drawn = frame.querySelectorAll('[data-yomi-translations] li').length;
					const overlayResized =
						canvas &&
						drawn &&
						mutations.some(
							(change) => change.target === canvas && change.attributeName === 'width'
						);
					const elapsed = performance.now() - start;
					if (overlayResized && canvas.getContext('2d')) firstMs ??= elapsed;
					if (state !== 'failed' && !(state === 'done' && overlayResized)) return;
					clearTimeout(timeout);
					observer.disconnect();
					resolve({ firstMs, totalMs: elapsed, drawn });
				});
				const timeout = setTimeout(() => {
					observer.disconnect();
					reject(new Error('No final overlay or failure within five minutes'));
				}, 300_000);
				observer.observe(frame, {
					subtree: true,
					attributes: true,
					attributeFilter: ['width', 'data-yomi-frame']
				});
			},
			{ capture: true, once: true }
		);
		return { promise };
	});
	await button.click({ trial: true });
	return async () => {
		await button.click();
		return timing.evaluate(({ promise }) => promise);
	};
}
