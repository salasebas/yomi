import { plugin as shadcnExtra } from '@salasebas/shadcn-lint-extra';
import { plugin as shadcn } from '@shadcn/lint';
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
		'shadcn/no-inline-styles': 'error',
		'shadcn/no-restyle': [
			'error',
			{
				allow: ['layout'],
				contracts: [{ pattern: '^Empty$', allow: ['layout', 'border'] }]
			}
		],
		'shadcn/no-unknown-classes': 'error',
		'shadcn/require-static-classes': 'error'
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
		extends: [shadcnExtra.configs.recommended],
		plugins: { ...designSystem.plugins, svelte },
		rules: {
			...designSystem.rules,
			'svelte/no-restricted-html-elements': [
				'error',
				{
					elements: ['button', 'input', 'select', 'textarea'],
					message: 'Use the matching component from @yomi/svelte-ui.'
				}
			],
			'shadcn-extra/max-text-length': ['error', limits.maxTextLength],
			'shadcn-extra/max-variant-uses': ['error', limits.maxVariantUses],
			'shadcn-extra/require-item-group': [
				'error',
				{ componentImports: ['^@yomi/svelte-ui/components/'] }
			]
		}
	},
	{
		...designSystem,
		files: ['**/*.ts'],
		languageOptions: { parser: tsParser }
	}
]);
