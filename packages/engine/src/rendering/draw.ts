import type { PageRegion } from '../pipeline';
import { type Size } from '../geometry';
import { fitText, fontRange, textArea, type TextLayout } from './layout';

/** Lettering colors: dark ink with a paper-white outline, readable on any artwork. */
const INK = '#141414';
const OUTLINE = '#ffffff';
const OUTLINE_RATIO = 0.22;
const FONT_WEIGHT = 700;

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function fontFor(fontSize: number, fontFamily: string): string {
	return `${FONT_WEIGHT} ${fontSize}px ${fontFamily}`;
}

/** Lays out every translation of a page in image pixels with the context's text metrics. */
export function layoutPage(
	context: Context2D,
	page: Size & { readonly regions: readonly PageRegion[] },
	fontFamily: string
): { region: PageRegion; layout: TextLayout }[] {
	const range = fontRange(page);
	const measure = (text: string, fontSize: number) => {
		context.font = fontFor(fontSize, fontFamily);
		return context.measureText(text).width;
	};
	return page.regions.map((region) => ({
		region,
		layout: fitText({
			text: region.translation,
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
	fontFamily: string
): void {
	const area = textArea(region);
	const centerX = (area.x1 + area.x2) / 2;
	const centerY = (area.y1 + area.y2) / 2;
	context.font = fontFor(layout.fontSize, fontFamily);
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	context.lineJoin = 'round';
	context.lineWidth = layout.fontSize * OUTLINE_RATIO;
	context.strokeStyle = OUTLINE;
	context.fillStyle = INK;
	layout.lines.forEach(({ text }, index) => {
		const y = centerY + (index - (layout.lines.length - 1) / 2) * layout.lineHeight;
		context.strokeText(text, centerX, y);
		context.fillText(text, centerX, y);
	});
}
