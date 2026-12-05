import type { AST } from 'svelte-eslint-parser';

/** The name a component tag is written with, such as `Button` or `Select.Item`. */
export function componentName(name: AST.SvelteElement['name']): string {
	if (name.type === 'SvelteMemberExpressionName') {
		return `${componentName(name.object)}.${name.property.name}`;
	}
	return name.name;
}
