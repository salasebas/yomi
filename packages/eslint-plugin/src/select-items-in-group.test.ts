import { describe, it } from 'bun:test';
import tsParser from '@typescript-eslint/parser';
import { RuleTester } from 'eslint';
import svelteParser from 'svelte-eslint-parser';
import { selectItemsInGroup } from './select-items-in-group.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
	languageOptions: { parser: svelteParser, parserOptions: { parser: tsParser } }
});

const options = [{ module: '@yomi/svelte-ui/components/select' }];

const imports = `<script lang="ts">
	import * as DropdownMenu from '@yomi/svelte-ui/components/dropdown-menu';
	import * as Select from '@yomi/svelte-ui/components/select';
</script>
`;

const outsideGroup = (item: string) => ({ messageId: 'outsideGroup', data: { item } });

ruleTester.run('select-items-in-group', selectItemsInGroup, {
	valid: [
		{
			code: `${imports}<Select.Content><Select.Group>{#each items as item (item)}<Select.Item value={item} />{/each}</Select.Group></Select.Content>`,
			options
		},
		{
			code: `<script lang="ts">
	import { SelectContent, SelectGroup, SelectItem } from '@yomi/svelte-ui/components/select';
</script>
<SelectContent><SelectGroup><SelectItem value="a" /></SelectGroup></SelectContent>`,
			options
		},
		{
			code: `${imports}<DropdownMenu.Content><DropdownMenu.Item /></DropdownMenu.Content>`,
			options
		}
	],
	invalid: [
		{
			code: `${imports}<Select.Content>{#each items as item (item)}<Select.Item value={item} />{/each}</Select.Content>`,
			options,
			errors: [outsideGroup('Select.Item')]
		},
		{
			code: `${imports}<Select.Content><DropdownMenu.Group><Select.Item value="a" /></DropdownMenu.Group></Select.Content>`,
			options,
			errors: [outsideGroup('Select.Item')]
		},
		{
			code: `<SelectContent><SelectItem value="a" /></SelectContent>
<script lang="ts">
	import { SelectContent, SelectItem } from '@yomi/svelte-ui/components/select';
</script>`,
			options,
			errors: [outsideGroup('SelectItem')]
		}
	]
});
