import type { TranslatorKind } from '@yomi/reader/job';

export const TRANSLATOR_DESCRIPTIONS: Record<TranslatorKind, string> = {
	chrome: 'Built into Chrome. Translates each bubble on its own.',
	nano: 'Reads this page’s text with up to two earlier pages. Install Chrome’s language pack as a backup.',
	local: 'Runs on your GPU and reads the whole page, so names and tone stay consistent.',
	api: 'A model of your choice, through your own key. Reads the whole page, so names and tone stay consistent.'
};
export const NO_WEBGPU = 'This device has no WebGPU, so the local model is not available.';
