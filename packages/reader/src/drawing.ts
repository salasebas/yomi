import { drawLayout, layoutPage } from '@yomi/engine';
import { base64ToBytes } from './base64';
import type { EncodedPatch } from './job';
import { letteringStyle, type LetteringPreferences } from './lettering';
import type { DecodedPatch, Drawing } from './page-image.svelte';

export function decodePatches(patches: readonly EncodedPatch[]): Promise<DecodedPatch[]> {
	return Promise.all(
		patches.map(async (patch) => ({
			box: patch.box,
			bitmap: await createImageBitmap(new Blob([base64ToBytes(patch.png)], { type: 'image/png' }))
		}))
	);
}

/**
 * Draws the patches that clear the source text, then the lettering. The context transform maps
 * image pixels, so the overlay and a downloaded image lay out every bubble the same way.
 */
export function drawTranslation(
	context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
	{ page, patches, targetLanguage }: Drawing,
	{ lettering, scale }: { readonly lettering: LetteringPreferences; readonly scale: number }
): void {
	const style = letteringStyle(lettering, targetLanguage, scale);
	for (const patch of patches) context.drawImage(patch.bitmap, patch.box.x1, patch.box.y1);
	for (const { region, layout } of layoutPage(context, page, style)) {
		drawLayout(context, region, layout, style);
	}
}
