import tailwindcss from '@tailwindcss/vite';
import { Launcher } from 'chrome-launcher';
import { defineConfig } from 'wxt';

const devKey =
	'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA14mAKu1bL86KGdjS9e0hhpmqtw1/90dBZNiU6xfmggEIM6eZb8mU6chyaSwLvAN3l5p/aqbx52sDUgZBfYjI2qtWHhIW+iTHo+f6XFQIV1JwgEExdFPKD8RfbxZZFVvPjodvCOzDZkFY651KTv7SJUtt6I2zJ9faJJdmEncwh6KoaZfUUwJsNIZIjRsKjUh3S+NmsnV9FvbnJ7fJPaQQq+bMnHg/sJgAAkOO5HcyNfKQErOKUu8oBOVxGs6CICE9d/9H3J7Fs2W3uRDZWd2fJLqfq8eQ2KTd2pFlklAm/hsJMxd15mer6UMuwu3Pm6Ti/NjZa6osyqTVZRhNP5YtMQIDAQAB';

// web-ext disables OptimizationHints, which makes Gemini Nano unavailable. Chrome uses the
// last --disable-features switch, so keep the launcher's other defaults in that switch.
const disableFeatures = '--disable-features=';
const disabledFeatures = Launcher.defaultFlags()
	.filter((flag) => flag.startsWith(disableFeatures))
	.flatMap((flag) => flag.slice(disableFeatures.length).split(','))
	.filter((feature) => feature !== 'OptimizationHints');

export default defineConfig({
	srcDir: 'src',
	modules: ['@wxt-dev/module-svelte'],
	vite: () => ({
		plugins: [tailwindcss()]
	}),
	zip: { artifactTemplate: 'yomi-{{browser}}.zip' },
	// WXT's development browser starts from a new profile each time unless given one.
	webExt: {
		chromiumArgs: [
			'--user-data-dir=./.wxt/chrome-data',
			disableFeatures + disabledFeatures.join(',')
		]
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
		web_accessible_resources: [
			{ resources: ['fonts/comic-neue-bold.woff2'], matches: ['<all_urls>'] }
		]
	})
});
