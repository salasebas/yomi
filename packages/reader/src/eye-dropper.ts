import type { HexColor } from '@yomi/engine';

declare global {
	interface Window {
		/** Chromium's EyeDropper API, which TypeScript's DOM library leaves out. */
		readonly EyeDropper?: new () => { open(): Promise<{ readonly sRGBHex: string }> };
	}
}

export function canSampleColor(): boolean {
	return typeof window !== 'undefined' && window.EyeDropper !== undefined;
}

/**
 * Lets the user pick a color anywhere on the screen. Call it from a click; it resolves `undefined`
 * when the user dismisses the picker.
 */
export async function sampleColor(): Promise<HexColor | undefined> {
	if (!window.EyeDropper) return undefined;
	try {
		const { sRGBHex } = await new window.EyeDropper().open();
		return sRGBHex.toLowerCase();
	} catch (error) {
		if (error instanceof DOMException && error.name === 'AbortError') return undefined;
		throw error;
	}
}
