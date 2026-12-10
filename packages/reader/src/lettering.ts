import { TARGET_LANGUAGES, type LetteringStyle, type TargetLanguage } from '@yomi/engine';
import { z } from 'zod';

export const LETTERING_FONT_IDS = ['comic-neue', 'bangers', 'atkinson-hyperlegible'] as const;
export type LetteringFontId = (typeof LETTERING_FONT_IDS)[number];

/** A lettering font each app serves from its `fonts/` folder, with its OFL text next to it. */
export interface LetteringFont {
	readonly id: LetteringFontId;
	readonly name: string;
	readonly file: `${string}.woff2`;
	readonly weight: number;
	/** The rest of the CSS font stack, for a page where the bundled file fails to load. */
	readonly fallback: string;
	/** The target languages whose every letter the font has. */
	readonly languages: readonly TargetLanguage[];
}

export const LETTERING_FONTS: { readonly [Id in LetteringFontId]: LetteringFont & { id: Id } } = {
	'comic-neue': {
		id: 'comic-neue',
		name: 'Comic Neue',
		file: 'comic-neue-bold.woff2',
		weight: 700,
		fallback: "'Comic Neue', 'Comic Sans MS', sans-serif",
		languages: ['en', 'es']
	},
	bangers: {
		id: 'bangers',
		name: 'Bangers',
		file: 'bangers.woff2',
		weight: 400,
		fallback: 'Bangers, Impact, sans-serif',
		languages: ['en', 'es']
	},
	'atkinson-hyperlegible': {
		id: 'atkinson-hyperlegible',
		name: 'Atkinson Hyperlegible',
		file: 'atkinson-hyperlegible-bold.woff2',
		weight: 700,
		fallback: "'Atkinson Hyperlegible', sans-serif",
		languages: ['en', 'es']
	}
};

/** The font of a target language the user has not chosen one for. */
const DEFAULT_FONT: LetteringFontId = 'comic-neue';

/** The fonts that can letter `language`, in the order the settings list them. */
export function fontsFor(language: TargetLanguage): LetteringFont[] {
	return LETTERING_FONT_IDS.map((id) => LETTERING_FONTS[id]).filter((font) =>
		font.languages.includes(language)
	);
}

export const OUTLINE_WIDTHS = ['none', 'thin', 'medium', 'thick'] as const;
export type OutlineWidth = (typeof OUTLINE_WIDTHS)[number];

export function isOutlineWidth(value: unknown): value is OutlineWidth {
	return OUTLINE_WIDTHS.some((width) => width === value);
}

/** The outline's stroke width as a share of the font size; `medium` is the width Yomi always drew. */
const OUTLINE_RATIOS: Record<OutlineWidth, number> = {
	none: 0,
	thin: 0.12,
	medium: 0.22,
	thick: 0.34
};

/** The range of the smallest text size, in CSS pixels on the screen. */
export const MIN_FONT_SIZE_RANGE = { min: 6, max: 24 } as const;

/** How the user wants translations lettered; each field falls back to its default on its own. */
export const LetteringPreferences = z.object({
	/** The font chosen for each target language. */
	fonts: z
		.partialRecord(z.enum(TARGET_LANGUAGES), z.enum(LETTERING_FONT_IDS).catch(DEFAULT_FONT))
		.catch({}),
	/** The smallest text size, in CSS pixels on the screen. */
	minFontSize: z
		.number()
		.int()
		.min(MIN_FONT_SIZE_RANGE.min)
		.max(MIN_FONT_SIZE_RANGE.max)
		.catch(MIN_FONT_SIZE_RANGE.min),
	uppercase: z.boolean().catch(false),
	outline: z.enum(OUTLINE_WIDTHS).catch('medium')
});

export type LetteringPreferences = z.infer<typeof LetteringPreferences>;

export function fontOf(preferences: LetteringPreferences, language: TargetLanguage): LetteringFont {
	return LETTERING_FONTS[preferences.fonts[language] ?? DEFAULT_FONT];
}

/** Where an app serves each lettering font. */
export type FontUrl = (font: LetteringFont) => string;

const faceName = (font: LetteringFont) => `Yomi ${font.name}`;

/**
 * The style for a page shown `scale` CSS pixels per image pixel. The smallest size is a size on
 * the screen, so it covers more image pixels on a page shown smaller.
 */
export function letteringStyle(
	preferences: LetteringPreferences,
	language: TargetLanguage,
	scale: number
): LetteringStyle {
	const font = fontOf(preferences, language);
	return {
		fontFamily: `'${faceName(font)}', ${font.fallback}`,
		fontWeight: font.weight,
		minFontSize: preferences.minFontSize / scale,
		uppercase: preferences.uppercase,
		outlineWidth: OUTLINE_RATIOS[preferences.outline]
	};
}

const loading = new Map<LetteringFontId, Promise<void>>();

/**
 * Adds the font to `fonts`, the font set of the document or worker that draws with it. It loads
 * from bytes, not a URL in CSS, so the page's Content Security Policy cannot block it.
 */
export function loadLetteringFont(
	font: LetteringFont,
	url: string,
	fonts: FontFaceSet
): Promise<void> {
	let load = loading.get(font.id);
	if (!load) {
		load = (async () => {
			const response = await fetch(url);
			const face = new FontFace(faceName(font), await response.arrayBuffer(), {
				weight: String(font.weight)
			});
			fonts.add(await face.load());
		})().catch((error: unknown) =>
			console.warn(`Yomi could not load its lettering font ${font.name}`, error)
		);
		loading.set(font.id, load);
	}
	return load;
}
