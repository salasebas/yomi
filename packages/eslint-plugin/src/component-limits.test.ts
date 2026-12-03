import { describe, it } from 'bun:test';
import { RuleTester } from 'eslint';
import svelteParser from 'svelte-eslint-parser';
import { componentLimits, type ComponentLimits } from './component-limits.ts';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parser: svelteParser } });

const limits: ComponentLimits = {
	Button: { maxTextLength: 12, maxPerVariant: { default: 1 } },
	'Card.Title': { maxTextLength: 10 }
};
const options = [limits];

ruleTester.run('component-limits', componentLimits, {
	valid: [
		{ code: '<Button>Save</Button><Button variant="outline">Cancel</Button>', options },
		{
			code: `<script>let active = $state(false)</script>
<Button>Save</Button>
{#each [1, 2] as item}<Button variant={active ? 'secondary' : 'ghost'}>{item}</Button>{/each}`,
			options
		},
		{ code: '<Button>Save</Button><Button {...props}>Open</Button>', options },
		{ code: '<Button>Save</Button><Button variant={kind}>{label}</Button>', options },
		{ code: '<Card.Title>Settings</Card.Title><Badge>A very long badge label</Badge>', options }
	],
	invalid: [
		{
			code: '<Button>Save</Button><Button variant="default">Send</Button>',
			options,
			errors: [{ messageId: 'tooMany', column: 22 }]
		},
		{
			code: `<script>let primary = $state(true)</script>
<Button>Save</Button>
<Button variant={primary ? 'default' : 'ghost'}>Send</Button>`,
			options,
			errors: [{ messageId: 'tooMany', line: 3 }]
		},
		{
			code: '{#each [1, 2] as item}<Button>Open {item}</Button>{/each}',
			options,
			errors: [{ messageId: 'repeated' }]
		},
		{
			code: '<Button variant="ghost">Download <b>every</b> page</Button>',
			options,
			errors: [{ messageId: 'tooLong', data: { component: 'Button', length: '19', max: '12' } }]
		},
		{
			code: '<Card.Title>Translation settings</Card.Title>',
			options,
			errors: [{ messageId: 'tooLong' }]
		}
	]
});
