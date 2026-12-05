import type { Rule } from 'eslint';
import type { AST } from 'svelte-eslint-parser';

export type NoPrimitivePaddingOptions = {
	/** Imports from module paths that start with this are primitives. */
	readonly from: string;
};

/** Tailwind's padding utilities, physical and logical. */
const PADDING = /^-?(p|px|py|ps|pe|pt|pr|pb|pl|pbs|pbe)-/;

type Node = { readonly type: string; readonly [key: string]: unknown };

function isNode(value: unknown): value is Node {
	return typeof value === 'object' && value !== null && 'type' in value;
}

/** Every string a class expression can produce, from its string literals and template parts. */
function classStrings(node: unknown): string[] {
	if (!isNode(node)) return [];
	if (node.type === 'Literal') return typeof node.value === 'string' ? [node.value] : [];
	if (node.type === 'TemplateElement') {
		const value = node.value;
		return typeof value === 'object' && value !== null && 'cooked' in value
			? [String(value.cooked ?? '')]
			: [];
	}
	return Object.entries(node)
		.filter(([key]) => key !== 'parent')
		.flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
		.flatMap(classStrings);
}

function attributeStrings(attribute: AST.SvelteAttribute): string[] {
	return attribute.value.flatMap((part) =>
		part.type === 'SvelteLiteral' ? [part.value] : classStrings(part.expression)
	);
}

/** The utility a class names, without its variants (`md:`, `hover:`) or its `!` modifier. */
function utility(token: string): string {
	let depth = 0;
	let start = 0;
	for (let index = 0; index < token.length; index++) {
		const char = token[index];
		if (char === '[') depth += 1;
		else if (char === ']') depth -= 1;
		else if (char === ':' && depth === 0) start = index + 1;
	}
	return token.slice(start).replace(/^!|!$/g, '');
}

function rootName(name: AST.SvelteElement['name']): string {
	return name.type === 'SvelteMemberExpressionName' ? rootName(name.object) : name.name;
}

function componentName(name: AST.SvelteElement['name']): string {
	if (name.type === 'SvelteMemberExpressionName') {
		return `${componentName(name.object)}.${name.property.name}`;
	}
	return name.name;
}

const meta: Rule.RuleMetaData = {
	type: 'problem',
	docs: {
		description:
			'Disallow padding utilities on design-system primitives; their padding comes from their size variants and the theme.'
	},
	schema: [
		{
			type: 'object',
			additionalProperties: false,
			required: ['from'],
			properties: { from: { type: 'string', minLength: 1 } }
		}
	],
	messages: {
		padding:
			'{{component}} gets its padding from its size variants and the theme, so `{{token}}` is not allowed. Pick a size, or change the padding of every {{component}} in packages/theme/theme.css.'
	}
};

export const noPrimitivePadding = {
	meta,
	create(context: Rule.RuleContext) {
		const { from }: NoPrimitivePaddingOptions = context.options[0];
		const primitives = new Set<string>();

		return {
			ImportDeclaration(node: Rule.Node) {
				if (node.type !== 'ImportDeclaration') return;
				if (typeof node.source.value !== 'string' || !node.source.value.startsWith(from)) return;
				for (const specifier of node.specifiers) primitives.add(specifier.local.name);
			},
			SvelteElement(element: AST.SvelteElement) {
				if (element.kind !== 'component' || !primitives.has(rootName(element.name))) return;
				for (const attribute of element.startTag.attributes) {
					if (attribute.type !== 'SvelteAttribute' || attribute.key.name !== 'class') continue;
					const tokens = attributeStrings(attribute).flatMap((text) => text.split(/\s+/));
					for (const token of tokens.filter((candidate) => PADDING.test(utility(candidate)))) {
						context.report({
							loc: attribute.loc,
							messageId: 'padding',
							data: { component: componentName(element.name), token }
						});
					}
				}
			}
		};
	}
};
