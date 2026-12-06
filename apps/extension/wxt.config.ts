import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
	srcDir: 'src',
	modules: ['@wxt-dev/module-svelte'],
	vite: () => ({
		plugins: [tailwindcss()]
	}),
	manifest: {
		name: 'Yomi — Manga Translator',
		description: 'Translate Japanese manga in place on any site. Images never leave your device.',
		permissions: ['storage', 'offscreen', 'unlimitedStorage'],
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
	}
});
