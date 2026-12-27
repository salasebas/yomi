import type { Box } from '@yomi/engine';
import { PageArea } from './page-area.svelte';
import {
	drawingOf,
	intersect,
	type DecodedPatch,
	type Drawing,
	type PageImage,
	type Placement,
	type Rect
} from './page-image.svelte';

type Target = PageArea | PageImage;

interface RegionBounds {
	readonly texts: readonly Rect[];
	readonly bubble: Rect | undefined;
}

function documentBox({ content, frame }: Placement, { page }: Drawing) {
	const scaleX = content.width / page.width;
	const scaleY = content.height / page.height;
	return ({ x1, y1, x2, y2 }: Box) =>
		intersect(frame, {
			left: content.left + x1 * scaleX,
			top: content.top + y1 * scaleY,
			width: (x2 - x1) * scaleX,
			height: (y2 - y1) * scaleY
		});
}

function overlaps(a: Rect, b: Rect): boolean {
	const shared = intersect(a, b);
	return shared.width > 0 && shared.height > 0;
}

function sameRegion(a: RegionBounds, b: RegionBounds): boolean {
	if (a.texts.some((text) => b.texts.some((other) => overlaps(text, other)))) return true;
	if (!a.bubble || !b.bubble) return false;
	const shared = intersect(a.bubble, b.bubble);
	const smaller = Math.min(a.bubble.width * a.bubble.height, b.bubble.width * b.bubble.height);
	return shared.width * shared.height > smaller / 2;
}

export function visibleDrawings(
	images: readonly PageImage[],
	areas: readonly PageArea[],
	peeked: Target | undefined
): Map<Target, Drawing> {
	const drawings = new Map<Target, Drawing>();
	const claimed: RegionBounds[] = [];
	const claimedByAreas: RegionBounds[] = [];
	const original = (target: Target) => target.showOriginal || target === peeked;
	const targets = [...images, ...areas].sort(
		(a, b) => Number(original(b)) - Number(original(a)) || b.requestOrder - a.requestOrder
	);
	for (const target of targets) {
		const drawing = drawingOf(target.status);
		if (!drawing || !target.isVisible) continue;
		const isArea = target instanceof PageArea;
		const showOriginal = original(target);
		const { frame } = target.placement;
		if (
			!isArea &&
			!areas.some((area) => overlaps(frame, area.placement.frame)) &&
			drawing.page.regions.every((region) => region.translation.trim())
		) {
			if (!showOriginal) drawings.set(target, drawing);
			continue;
		}
		const above = isArea ? claimed : claimedByAreas;
		const toDocument = documentBox(target.placement, drawing);
		const { page, patches } = drawing;
		const boxes: RegionBounds[] = [];
		const keptPatches: DecodedPatch[] = [];
		let offset = 0;
		const regions = page.regions.filter((region) => {
			const start = offset;
			offset += region.texts.length;
			if (!showOriginal && !region.translation.trim()) return false;
			const bounds = {
				texts: region.texts.map(toDocument),
				bubble: region.kind === 'bubble' ? toDocument(region.bubble) : undefined
			};
			if (!showOriginal && above.some((other) => sameRegion(other, bounds))) return false;
			boxes.push(bounds);
			keptPatches.push(...patches.slice(start, offset));
			return true;
		});
		claimed.push(...boxes);
		if (isArea) claimedByAreas.push(...boxes);
		if (showOriginal || !regions.length) continue;
		const visible =
			regions.length === page.regions.length
				? drawing
				: {
						targetLanguage: drawing.targetLanguage,
						page: { ...page, regions },
						patches: keptPatches
					};
		drawings.set(target, visible);
	}
	return drawings;
}
