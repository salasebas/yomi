import tailwindcss from '@tailwindcss/vite';
import { COMMAND_SHORTCUTS } from '@yomi/reader/commands';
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
		permissions: ['storage', 'offscreen', 'unlimitedStorage', 'contextMenus'],
		host_permissions: ['<all_urls>'],
		commands: Object.fromEntries(
			COMMAND_SHORTCUTS.map(({ command, description, key }) => [
				command,
				{ description, suggested_key: { default: `Alt+Shift+${key}` } }
			])
		),
		content_security_policy: {
			extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"
		},
		cross_origin_embedder_policy: { value: 'require-corp' },
		cross_origin_opener_policy: { value: 'same-origin' },
		web_accessible_resources: [
			{ resources: ['fonts/comic-neue-bold.woff2'], matches: ['<all_urls>'] }
		]
	}
});
