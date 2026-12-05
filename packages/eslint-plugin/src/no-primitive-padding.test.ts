import { describe, it } from 'bun:test';
import tsParser from '@typescript-eslint/parser';
import { RuleTester } from 'eslint';
import svelteParser from 'svelte-eslint-parser';
import { noPrimitivePadding } from './no-primitive-padding.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
	languageOptions: { parser: svelteParser, parserOptions: { parser: tsParser } }
});

const options = [{ from: '@yomi/svelte-ui/components/' }];

const imports = `<script lang="ts">
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Select from '@yomi/svelte-ui/components/select';
	import Local from './Local.svelte';
</script>
`;

ruleTester.run('no-primitive-padding', noPrimitivePadding, {
	valid: [
		{ code: `${imports}<Select.Trigger class="w-full" size="sm" />`, options },
		{ code: `${imports}<div class="p-2"><Button>Save</Button></div>`, options },
		{ code: `${imports}<Local class="px-4" />`, options },
		{
			code: `${imports}<Button class="pointer-events-none place-self-end peer-checked:flex">Save</Button>`,
			options
		}
	],
	invalid: [
		{
			code: `${imports}<Button class="w-full px-2">Save</Button>`,
			options,
			errors: [{ messageId: 'padding', data: { component: 'Button', token: 'px-2' } }]
		},
		{
			code: `${imports}<Select.Content class="md:pbs-4 !p-0" />`,
			options,
			errors: [
				{ messageId: 'padding', data: { component: 'Select.Content', token: 'md:pbs-4' } },
				{ messageId: 'padding', data: { component: 'Select.Content', token: '!p-0' } }
			]
		},
		{
			code: `${imports}<Button class={['shadow-md', wide && 'pe-6']}>Save</Button>`,
			options,
			errors: [{ messageId: 'padding', data: { component: 'Button', token: 'pe-6' } }]
		},
		{
			code: `${imports}<Select.Item class={\`gap-2 \${tight ? 'py-1' : ''}\`} value="a" />`,
			options,
			errors: [{ messageId: 'padding', data: { component: 'Select.Item', token: 'py-1' } }]
		}
	]
});
