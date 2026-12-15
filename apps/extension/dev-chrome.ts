import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext } from '@playwright/test';
import { Launcher } from 'chrome-launcher';
import type { ExtensionRunner, Wxt } from 'wxt';

const ublock = join(homedir(), '.yomi', 'ubol');

// Chrome needs component updates and OptimizationHints to install Gemini Nano.
const flags = Launcher.defaultFlags()
	.filter(
		(flag) => !['--disable-extensions', '--disable-component-update', '--mute-audio'].includes(flag)
	)
	.map((flag) => flag.replace('OptimizationHints,', ''));

export function devChrome({ config, logger }: Wxt): ExtensionRunner {
	let context: BrowserContext | undefined;
	const options = config.webExt.config;
	const userDataDir = join(config.root, '.wxt', 'chrome-data');

	return {
		async canOpen() {
			return true;
		},
		async openBrowser() {
			const { chromium } = await import('@playwright/test');
			context = await chromium.launchPersistentContext(userDataDir, {
				channel: 'chrome',
				executablePath: options.binaries?.chrome,
				headless: false,
				viewport: null,
				ignoreDefaultArgs: true,
				args: [
					...flags,
					'--remote-debugging-pipe',
					'--enable-unsafe-extension-debugging',
					'--disable-blink-features=AutomationControlled',
					...(options.chromiumArgs ?? []),
					`--user-data-dir=${userDataDir}`,
					...(options.startUrls ?? [])
				]
			});
			try {
				const browser = context.browser();
				if (!browser) throw new Error('Chrome did not expose a browser session.');
				const session = await browser.newBrowserCDPSession();
				const settings = await context.newPage();
				await settings.goto('chrome://extensions/');
				await settings.locator('#devMode').setChecked(true, { timeout: 5000 });
				await settings.close();
				await session.send('Extensions.loadUnpacked', {
					path: config.outDir,
					enableInIncognito: true
				});
				if (existsSync(ublock)) {
					try {
						await session.send('Extensions.loadUnpacked', { path: ublock });
					} catch (error) {
						logger.warn(`Could not load uBlock Origin Lite from ${ublock}`, error);
					}
				}
				await session.detach();
			} catch (error) {
				await context.close();
				throw error;
			}
		},
		async closeBrowser() {
			await context?.close();
		}
	};
}
