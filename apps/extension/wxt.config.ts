import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';
import { devChrome } from './dev-chrome';

const devKey =
	'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA14mAKu1bL86KGdjS9e0hhpmqtw1/90dBZNiU6xfmggEIM6eZb8mU6chyaSwLvAN3l5p/aqbx52sDUgZBfYjI2qtWHhIW+iTHo+f6XFQIV1JwgEExdFPKD8RfbxZZFVvPjodvCOzDZkFY651KTv7SJUtt6I2zJ9faJJdmEncwh6KoaZfUUwJsNIZIjRsKjUh3S+NmsnV9FvbnJ7fJPaQQq+bMnHg/sJgAAkOO5HcyNfKQErOKUu8oBOVxGs6CICE9d/9H3J7Fs2W3uRDZWd2fJLqfq8eQ2KTd2pFlklAm/hsJMxd15mer6UMuwu3Pm6Ti/NjZa6osyqTVZRhNP5YtMQIDAQAB';

export default defineConfig({
	srcDir: 'src',
	modules: ['@wxt-dev/module-svelte'],
	vite: () => ({
		plugins: [tailwindcss()]
	}),
	zip: { artifactTemplate: 'yomi-{{browser}}.zip' },
	hooks: {
		'config:resolved'(wxt) {
			const { command, browser, webExt } = wxt.config;
			if (command === 'serve' && browser === 'chrome' && !webExt.config.disabled) {
				wxt.runner = devChrome(wxt);
			}
		}
	},
	manifest: ({ command }) => ({
		// Chrome derives an unpacked extension's ID from its folder unless the manifest has a key, and
		// keeps models, settings and Translator API grants per ID. Only `wxt dev` gets the key: the
		// Chrome Web Store assigns the published ID and rejects a new item whose manifest has one.
		...(command === 'serve' && { key: devKey }),
		name: 'Yomi — Manga Translator',
		description: 'Translate Japanese manga in place on any site. Images never leave your device.',
		permissions: ['storage', 'offscreen', 'unlimitedStorage', 'contextMenus'],
		host_permissions: ['<all_urls>'],
		content_security_policy: {
			extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"
		},
		cross_origin_embedder_policy: { value: 'require-corp' },
		cross_origin_opener_policy: { value: 'same-origin' },
		commands: {
			'select-area': {
				suggested_key: { default: 'Alt+Shift+Y' },
				description: 'Select an area of the tab to translate'
			},
			'repeat-area': {
				suggested_key: { default: 'Alt+Shift+R' },
				description: 'Translate the last area again'
			}
		},
		web_accessible_resources: [
			{ resources: ['fonts/comic-neue-bold.woff2'], matches: ['<all_urls>'] }
		]
	})
});
