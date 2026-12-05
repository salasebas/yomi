/** An axis-aligned rectangle in image pixels; `x2` and `y2` are exclusive. */
export interface Box {
	readonly x1: number;
	readonly y1: number;
	readonly x2: number;
	readonly y2: number;
}

export interface Size {
	readonly width: number;
	readonly height: number;
}

export function boxWidth(box: Box): number {
	return Math.max(0, box.x2 - box.x1);
}

export function boxHeight(box: Box): number {
	return Math.max(0, box.y2 - box.y1);
}

export function area(box: Box): number {
	return boxWidth(box) * boxHeight(box);
}

export function intersection(a: Box, b: Box): Box {
	return {
		x1: Math.max(a.x1, b.x1),
		y1: Math.max(a.y1, b.y1),
		x2: Math.min(a.x2, b.x2),
		y2: Math.min(a.y2, b.y2)
	};
}

export function union(a: Box, b: Box): Box {
	return {
		x1: Math.min(a.x1, b.x1),
		y1: Math.min(a.y1, b.y1),
		x2: Math.max(a.x2, b.x2),
		y2: Math.max(a.y2, b.y2)
	};
}

export function iou(a: Box, b: Box): number {
	const shared = area(intersection(a, b));
	return shared === 0 ? 0 : shared / (area(a) + area(b) - shared);
}

/** Share of `inner`'s area that lies inside `outer`. */
export function coverage(inner: Box, outer: Box): number {
	const innerArea = area(inner);
	return innerArea === 0 ? 0 : area(intersection(inner, outer)) / innerArea;
}

export function expand(box: Box, margin: number): Box {
	return { x1: box.x1 - margin, y1: box.y1 - margin, x2: box.x2 + margin, y2: box.y2 + margin };
}

/** Rounds outward to whole pixels and clips to the image. */
export function clampToImage(box: Box, size: Size): Box {
	return {
		x1: Math.max(0, Math.floor(box.x1)),
		y1: Math.max(0, Math.floor(box.y1)),
		x2: Math.min(size.width, Math.ceil(box.x2)),
		y2: Math.min(size.height, Math.ceil(box.y2))
	};
}

/** Shrinks a box around its center to `scale` of its width and height. */
export function scaleAround(box: Box, scale: number): Box {
	const dx = (boxWidth(box) * (1 - scale)) / 2;
	const dy = (boxHeight(box) * (1 - scale)) / 2;
	return { x1: box.x1 + dx, y1: box.y1 + dy, x2: box.x2 - dx, y2: box.y2 - dy };
}
