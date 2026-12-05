import { componentLimits } from './component-limits.ts';
import { noPrimitivePadding } from './no-primitive-padding.ts';

export default {
	meta: { name: '@yomi/eslint-plugin' },
	rules: { 'component-limits': componentLimits, 'no-primitive-padding': noPrimitivePadding }
};
