import type { Rule } from 'eslint';
import type { AST } from 'svelte-eslint-parser';

type ComponentLimit = {
	readonly maxTextLength?: number;
	readonly maxPerVariant?: Readonly<Record<string, number>>;
};

export type ComponentLimits = Readonly<Record<string, ComponentLimit>>;

const DEFAULT_VARIANT = 'default';

type SvelteNode = { readonly type: string; readonly parent?: SvelteNode | null };

function componentName(name: AST.SvelteElement['name']): string {
	if (name.type === 'SvelteMemberExpressionName') {
		return `${componentName(name.object)}.${name.property.name}`;
	}
	return name.name;
}

function insideEachBlock(node: SvelteNode): boolean {
	for (let parent = node.parent; parent; parent = parent.parent) {
		if (parent.type === 'SvelteEachBlock') return true;
	}
	return false;
}

function staticText(children: readonly AST.SvelteElement['children'][number][]): string {
	return children
		.map((child) => {
			if (child.type === 'SvelteText') return child.value;
			if (child.type === 'SvelteElement') return staticText(child.children);
			return '';
		})
		.join('');
}

function literalStrings(expression: AST.SvelteMustacheTag['expression']): string[] | null {
	if (expression.type === 'Literal') {
		return typeof expression.value === 'string' ? [expression.value] : null;
	}
	if (expression.type === 'ConditionalExpression') {
		const consequent = literalStrings(expression.consequent);
		const alternate = literalStrings(expression.alternate);
		return consequent && alternate ? [...consequent, ...alternate] : null;
	}
	return null;
}

function possibleVariants(element: AST.SvelteElement): string[] | null {
	const attributes = element.startTag.attributes;
	const variant = attributes.find(
		(attribute) => attribute.type === 'SvelteAttribute' && attribute.key.name === 'variant'
	);
	if (!variant || variant.type !== 'SvelteAttribute') {
		const canSetVariant = attributes.some(
			(attribute) =>
				attribute.type === 'SvelteSpreadAttribute' ||
				(attribute.type === 'SvelteShorthandAttribute' && attribute.key.name === 'variant')
		);
		return canSetVariant ? null : [DEFAULT_VARIANT];
	}
	const [value, ...rest] = variant.value;
	if (!value || rest.length > 0) return null;
	if (value.type === 'SvelteLiteral') return [value.value];
	if (value.type === 'SvelteMustacheTag') return literalStrings(value.expression);
	return null;
}

const meta: Rule.RuleMetaData = {
	type: 'suggestion',
	docs: {
		description:
			'Enforce per-component limits: the most characters of static text, and the most uses of a variant in one file.'
	},
	schema: [
		{
			type: 'object',
			additionalProperties: {
				type: 'object',
				additionalProperties: false,
				properties: {
					maxTextLength: { type: 'integer', minimum: 1 },
					maxPerVariant: {
						type: 'object',
						additionalProperties: { type: 'integer', minimum: 0 }
					}
				}
			}
		}
	],
	messages: {
		tooLong: '{{component}} text is {{length}} characters; the limit is {{max}}. Shorten the copy.',
		tooMany:
			'A file may use {{component}} variant="{{variant}}" at most {{max}} time(s); this is use {{count}}.',
		repeated:
			'{{component}} variant="{{variant}}" is limited to {{max}} per file, so it cannot render once per item of an {#each} block.'
	}
};

export const componentLimits = {
	meta,
	create(context: Rule.RuleContext) {
		const limits: ComponentLimits = context.options[0] ?? {};
		const counts = new Map<string, number>();

		return {
			SvelteElement(element: AST.SvelteElement) {
				if (element.kind !== 'component') return;
				const component = componentName(element.name);
				const limit = limits[component];
				if (!limit) return;
				const loc = element.startTag.loc;

				if (limit.maxTextLength !== undefined) {
					const text = staticText(element.children).replace(/\s+/g, ' ').trim();
					const length = [...text].length;
					if (length > limit.maxTextLength) {
						context.report({
							loc,
							messageId: 'tooLong',
							data: { component, length: String(length), max: String(limit.maxTextLength) }
						});
					}
				}

				for (const variant of possibleVariants(element) ?? []) {
					const max = limit.maxPerVariant?.[variant];
					if (max === undefined) continue;
					const data = { component, variant, max: String(max) };
					if (insideEachBlock(element)) {
						context.report({ loc, messageId: 'repeated', data });
						continue;
					}
					const key = `${component}:${variant}`;
					const count = (counts.get(key) ?? 0) + 1;
					counts.set(key, count);
					if (count > max) {
						context.report({ loc, messageId: 'tooMany', data: { ...data, count: String(count) } });
					}
				}
			}
		};
	}
};
