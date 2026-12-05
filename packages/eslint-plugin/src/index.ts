import { componentLimits } from './component-limits.ts';
import { noPrimitivePadding } from './no-primitive-padding.ts';
import { selectItemsInGroup } from './select-items-in-group.ts';

export default {
	meta: { name: '@yomi/eslint-plugin' },
	rules: {
		'component-limits': componentLimits,
		'no-primitive-padding': noPrimitivePadding,
		'select-items-in-group': selectItemsInGroup
	}
};
