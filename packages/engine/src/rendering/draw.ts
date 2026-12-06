import type { PageRegion } from '../pipeline';
import { boxHeight, boxWidth, type Size } from '../geometry';
import { fitText, fontRange, type TextLayout } from './layout';
import { letteringOf } from './lettering';

const OUTLINE_RATIO = 0.22;
/** Room between the text and the edge of its background fill, per font pixel. */
const BACKGROUND_PADDING = 0.35;
const FONT_WEIGHT = 700;

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The part of a 2D context that measures text. */
interface TextMeasurer {
	font: string;
	measureText(text: string): { readonly width: number };
}

export function fontFor(fontSize: number, fontFamily: string): string {
	return `${FONT_WEIGHT} ${fontSize}px ${fontFamily}`;
}

/**
 * Lays out every translation of a page in image pixels with the context's text metrics, in the
 * order they draw: from the lowest lettering layer to the highest, reading order within a layer.
 */
export function layoutPage(
	context: TextMeasurer,
	page: Size & { readonly regions: readonly PageRegion[] },
	fontFamily: string
): { region: PageRegion; layout: TextLayout }[] {
	const range = fontRange(page);
	const measure = (text: string, fontSize: number) => {
		context.font = fontFor(fontSize, fontFamily);
		return context.measureText(text).width;
	};
	return page.regions
		.map((region) => ({
			region,
			layout: fitText({
				text: region.translation,
				area: letteringOf(region).area,
				measure,
				minFontSize: range.min,
				maxFontSize: range.max
			})
		}))
		.sort((a, b) => letteringOf(a.region).layer - letteringOf(b.region).layer);
}

/**
 * Draws one laid-out translation centered in its lettering area, rotated and colored as its
 * lettering says. The context transform maps image pixels.
 */
export function drawLayout(
	context: Context2D,
	region: PageRegion,
	layout: TextLayout,
	fontFamily: string
): void {
	const { area, rotation, ink, outline, background } = letteringOf(region);
	context.save();
	context.translate((area.x1 + area.x2) / 2, (area.y1 + area.y2) / 2);
	context.rotate((rotation * Math.PI) / 180);
	context.font = fontFor(layout.fontSize, fontFamily);
	if (background) {
		const padding = layout.fontSize * BACKGROUND_PADDING;
		const textWidth = Math.max(0, ...layout.lines.map((line) => context.measureText(line).width));
		const width = Math.min(boxWidth(area), textWidth + 2 * padding);
		const height = Math.min(boxHeight(area), layout.lines.length * layout.lineHeight + padding);
		context.fillStyle = background;
		context.beginPath();
		context.roundRect(-width / 2, -height / 2, width, height, padding);
		context.fill();
	}
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	context.lineJoin = 'round';
	context.lineWidth = layout.fontSize * OUTLINE_RATIO;
	context.strokeStyle = outline;
	context.fillStyle = ink;
	layout.lines.forEach((line, index) => {
		const y = (index - (layout.lines.length - 1) / 2) * layout.lineHeight;
		context.strokeText(line, 0, y);
		context.fillText(line, 0, y);
	});
	context.restore();
}
