import { plugin as shadcn } from '@shadcn/lint';
import yomi from '@yomi/eslint-plugin';
import limits from '@yomi/svelte-ui/limits' with { type: 'json' };
import tsParser from '@typescript-eslint/parser';
import svelte from 'eslint-plugin-svelte';
import { defineConfig } from 'eslint/config';
import svelteParser from 'svelte-eslint-parser';

const designSystem = {
	plugins: { shadcn },
	settings: {
		shadcn: {
			ui: '@yomi/svelte-ui/components',
			themeImports: ['^@yomi/theme/', '^@yomi/svelte-ui/'],
			note: 'See DESIGN.md for the design rules.'
		}
	},
	rules: {
		'shadcn/no-raw-colors': ['error', { allow: [], deny: ['*-white', '*-black'] }],
		'shadcn/no-arbitrary-values': 'error',
		'shadcn/no-inline-styles': 'error'
	}
};

export default defineConfig([
	{
		ignores: [
			'**/.svelte-kit/',
			'**/.astro/',
			'**/.wxt/',
			'**/.output/',
			'**/dist/',
			'**/build/',
			'.claude/',
			'.agents/',
			'packages/svelte-ui/src/components/ui/',
			'packages/svelte-ui/src/hooks/',
			'packages/svelte-ui/src/highlighter.ts',
			'packages/svelte-ui/src/utils.ts'
		]
	},
	{
		...designSystem,
		files: ['**/*.svelte'],
		languageOptions: {
			parser: svelteParser,
			parserOptions: { parser: tsParser }
		},
		plugins: { ...designSystem.plugins, svelte, yomi },
		rules: {
			...designSystem.rules,
			'svelte/no-restricted-html-elements': [
				'error',
				{
					elements: ['button', 'input', 'select', 'textarea'],
					message: 'Use the matching component from @yomi/svelte-ui.'
				}
			],
			'yomi/component-limits': ['error', limits],
			'yomi/no-primitive-padding': ['error', { from: '@yomi/svelte-ui/components/' }],
			'yomi/select-items-in-group': ['error', { module: '@yomi/svelte-ui/components/select' }]
		}
	},
	{
		...designSystem,
		files: ['**/*.ts'],
		languageOptions: { parser: tsParser }
	}
]);
