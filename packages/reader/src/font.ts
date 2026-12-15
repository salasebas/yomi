/** Comic Neue Bold ships with each app; the rest of the stack covers a failed load. */
export const LETTERING_FONT = "'Yomi Comic Neue', 'Comic Neue', 'Comic Sans MS', sans-serif";

/** Where the font is served, and the font set of the document or worker that draws with it. */
export interface LetteringFont {
	readonly url: string;
	readonly fonts: FontFaceSet;
}

let loading: Promise<void> | undefined;

/**
 * Adds the font to the font set. It loads from bytes, not a URL in CSS, so the page's Content
 * Security Policy cannot block it.
 */
export function loadLetteringFont({ url, fonts }: LetteringFont): Promise<void> {
	loading ??= (async () => {
		const response = await fetch(url);
		const face = new FontFace('Yomi Comic Neue', await response.arrayBuffer(), { weight: '700' });
		fonts.add(await face.load());
	})().catch((error: unknown) => console.warn('Yomi could not load its lettering font', error));
	return loading;
}
