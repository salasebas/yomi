import { decodePatches, drawTranslation } from './drawing';
import { loadLetteringFont, type LetteringFont } from './font';
import type { ComposeRequest } from './job';
import { fetchImage } from './run-job';

/**
 * Draws a translation over its image at the image's full resolution and encodes it as a PNG. Run
 * it where the job ran: a page cannot read the pixels of an image from another origin.
 */
export async function composeTranslation(
	{ imageUrl, page, patches: encoded }: ComposeRequest,
	font: LetteringFont
): Promise<Blob> {
	const [image, patches] = await Promise.all([
		fetchImage(imageUrl),
		decodePatches(encoded),
		loadLetteringFont(font)
	]);
	try {
		const canvas = new OffscreenCanvas(page.width, page.height);
		const context = canvas.getContext('2d');
		if (!context) throw new Error('2D canvas is unavailable');
		context.drawImage(image, 0, 0, page.width, page.height);
		drawTranslation(context, { page, patches });
		return await canvas.convertToBlob({ type: 'image/png' });
	} finally {
		image.close();
		for (const patch of patches) patch.bitmap.close();
	}
}
