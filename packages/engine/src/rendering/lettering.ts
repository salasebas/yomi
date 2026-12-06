import type { TextRegion } from '../detection/regions';
import type { Box } from '../geometry';
import { textArea } from './layout';

/** A color as `#rrggbb`, the format of `<input type="color">` and the EyeDropper API. */
export type HexColor = string;

/** How one region's translation is set, once the user has placed or styled it by hand. */
export interface Lettering {
	/** Where the text is set, in image pixels, before rotation. */
	readonly area: Box;
	/** Clockwise, in degrees, around the center of `area`. */
	readonly rotation: number;
	readonly ink: HexColor;
	readonly outline: HexColor;
	/** A fill behind the text, for lettering over busy artwork; `null` draws none. */
	readonly background: HexColor | null;
	/** Regions draw from the lowest layer to the highest, so a higher one covers a lower one. */
	readonly layer: number;
}

/** Lettering colors: dark ink with a paper-white outline, readable on any artwork. */
export const DEFAULT_INK: HexColor = '#141414';
export const DEFAULT_OUTLINE: HexColor = '#ffffff';

/** The lettering the renderer uses for a region nobody has styled. */
export function automaticLettering(region: TextRegion): Lettering {
	return {
		area: textArea(region),
		rotation: 0,
		ink: DEFAULT_INK,
		outline: DEFAULT_OUTLINE,
		background: null,
		layer: 0
	};
}

export function letteringOf(region: TextRegion & { readonly lettering?: Lettering }): Lettering {
	return region.lettering ?? automaticLettering(region);
}
