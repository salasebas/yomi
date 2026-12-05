/** Comic Neue Bold ships with each app; the rest of the stack covers a failed load. */
export const LETTERING_FONT = "'Yomi Comic Neue', 'Comic Neue', 'Comic Sans MS', sans-serif";

let loading: Promise<void> | undefined;

/**
 * Adds the font to the page's font set. It loads from bytes, not a URL in CSS, so the page's
 * Content Security Policy cannot block it.
 */
export function loadLetteringFont(url: string): Promise<void> {
	loading ??= (async () => {
		const response = await fetch(url);
		const face = new FontFace('Yomi Comic Neue', await response.arrayBuffer(), { weight: '700' });
		document.fonts.add(await face.load());
	})().catch((error: unknown) => console.warn('Yomi could not load its lettering font', error));
	return loading;
}
