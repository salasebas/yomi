import type { PageRegion } from '../pipeline';
import { type Size } from '../geometry';
import { fitText, fontRange, textArea, type TextLayout } from './layout';

/** Lettering colors: dark ink with a paper-white outline, readable on any artwork. */
const INK = '#141414';
const OUTLINE = '#ffffff';

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The part of a 2D context that measures text. */
interface TextMeasurer {
	font: string;
	measureText(text: string): { readonly width: number };
}

/** How every translation of a page is lettered. */
export interface LetteringStyle {
	/** A CSS font family list, its first face already in the document's font set. */
	readonly fontFamily: string;
	readonly fontWeight: number;
	/** No translation is set smaller than this, in image pixels, even when it overflows its area. */
	readonly minFontSize: number;
	readonly uppercase: boolean;
	/** The outline's stroke width as a share of the font size; 0 draws no outline. */
	readonly outlineWidth: number;
}

export function fontFor(fontSize: number, style: LetteringStyle): string {
	return `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
}

/** Lays out every translation of a page in image pixels with the context's text metrics. */
export function layoutPage(
	context: TextMeasurer,
	page: Size & { readonly regions: readonly PageRegion[] },
	style: LetteringStyle
): { region: PageRegion; layout: TextLayout }[] {
	const range = fontRange(page, style.minFontSize);
	const measure = (text: string, fontSize: number) => {
		context.font = fontFor(fontSize, style);
		return context.measureText(text).width;
	};
	return page.regions.map((region) => ({
		region,
		layout: fitText({
			text: style.uppercase ? region.translation.toUpperCase() : region.translation,
			area: textArea(region),
			measure,
			minFontSize: range.min,
			maxFontSize: range.max
		})
	}));
}

/** Draws one laid-out translation centered in its area. The context transform maps image pixels. */
export function drawLayout(
	context: Context2D,
	region: PageRegion,
	layout: TextLayout,
	style: LetteringStyle
): void {
	const area = textArea(region);
	const centerX = (area.x1 + area.x2) / 2;
	const centerY = (area.y1 + area.y2) / 2;
	context.font = fontFor(layout.fontSize, style);
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	context.lineJoin = 'round';
	context.lineWidth = layout.fontSize * style.outlineWidth;
	context.strokeStyle = OUTLINE;
	context.fillStyle = INK;
	layout.lines.forEach((line, index) => {
		const y = centerY + (index - (layout.lines.length - 1) / 2) * layout.lineHeight;
		if (style.outlineWidth > 0) context.strokeText(line, centerX, y);
		context.fillText(line, centerX, y);
	});
}
