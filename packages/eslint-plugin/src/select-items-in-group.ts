import type { Rule } from 'eslint';
import type { AST } from 'svelte-eslint-parser';
import { componentName } from './component-name.ts';

export type SelectItemsInGroupOptions = {
	/** The module that exports the design system's Select parts. */
	readonly module: string;
};

const ITEM_EXPORTS = new Set(['Item', 'SelectItem']);
const GROUP_EXPORTS = new Set(['Group', 'SelectGroup']);

type SvelteNode = { readonly type: string; readonly parent?: SvelteNode | null };

function isElement(node: SvelteNode): node is SvelteNode & AST.SvelteElement {
	return node.type === 'SvelteElement';
}

function ancestorNames(element: SvelteNode): string[] {
	const names: string[] = [];
	for (let parent = element.parent; parent; parent = parent.parent) {
		if (isElement(parent)) names.push(componentName(parent.name));
	}
	return names;
}

const meta: Rule.RuleMetaData = {
	type: 'problem',
	docs: {
		description: "Require Select items inside a Select group, which carries the menu's padding."
	},
	schema: [
		{
			type: 'object',
			additionalProperties: false,
			required: ['module'],
			properties: { module: { type: 'string', minLength: 1 } }
		}
	],
	messages: {
		outsideGroup:
			"Put {{item}} inside a Select Group. The group carries the menu's padding, so an item outside it touches the menu's edges."
	}
};

export const selectItemsInGroup = {
	meta,
	create(context: Rule.RuleContext) {
		const { module }: SelectItemsInGroupOptions = context.options[0];
		const items = new Set<string>();
		const groups = new Set<string>();
		const components: AST.SvelteElement[] = [];

		return {
			ImportDeclaration(node: Rule.Node) {
				if (node.type !== 'ImportDeclaration' || node.source.value !== module) return;
				for (const specifier of node.specifiers) {
					const local = specifier.local.name;
					if (specifier.type === 'ImportNamespaceSpecifier') {
						items.add(`${local}.Item`);
						groups.add(`${local}.Group`);
					} else if (specifier.type === 'ImportSpecifier') {
						const imported =
							specifier.imported.type === 'Identifier'
								? specifier.imported.name
								: String(specifier.imported.value);
						if (ITEM_EXPORTS.has(imported)) items.add(local);
						if (GROUP_EXPORTS.has(imported)) groups.add(local);
					}
				}
			},
			SvelteElement(element: AST.SvelteElement) {
				if (element.kind === 'component') components.push(element);
			},
			'Program:exit'() {
				for (const element of components) {
					const item = componentName(element.name);
					if (!items.has(item)) continue;
					if (ancestorNames(element).some((name) => groups.has(name))) continue;
					context.report({ loc: element.startTag.loc, messageId: 'outsideGroup', data: { item } });
				}
			}
		};
	}
};
