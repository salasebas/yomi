import { decodePatches, drawTranslation } from './drawing';
import type { ComposeRequest } from './job';
import { fontOf, letteringStyle, loadLetteringFont, type FontUrl } from './lettering';
import { fetchImage } from './run-job';

/**
 * Draws a translation over its image at the image's full resolution and encodes it as a PNG. Run
 * it where the job ran: a page cannot read the pixels of an image from another origin.
 */
export async function composeTranslation(
	{ imageUrl, page, patches: encoded, lettering, targetLanguage, scale }: ComposeRequest,
	{ fontUrl, fonts }: { readonly fontUrl: FontUrl; readonly fonts: FontFaceSet }
): Promise<Blob> {
	const font = fontOf(lettering, targetLanguage);
	const [image, patches] = await Promise.all([
		fetchImage(imageUrl),
		decodePatches(encoded),
		loadLetteringFont(font, fontUrl(font), fonts)
	]);
	try {
		const canvas = new OffscreenCanvas(page.width, page.height);
		const context = canvas.getContext('2d');
		if (!context) throw new Error('2D canvas is unavailable');
		context.drawImage(image, 0, 0, page.width, page.height);
		drawTranslation(context, { page, patches }, letteringStyle(lettering, targetLanguage, scale));
		return await canvas.convertToBlob({ type: 'image/png' });
	} finally {
		image.close();
		for (const patch of patches) patch.bitmap.close();
	}
}
