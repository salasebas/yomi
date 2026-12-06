import type { Box } from '@yomi/engine';

export interface Point {
	readonly x: number;
	readonly y: number;
}

/** The smallest side, in image pixels, a lettering area keeps while it is resized. */
const MIN_SIDE = 12;
/** Degrees from upright within which a rotation snaps back to upright. */
const SNAP_DEGREES = 4;

export function centerOf(box: Box): Point {
	return { x: (box.x1 + box.x2) / 2, y: (box.y1 + box.y2) / 2 };
}

export function moveBox(box: Box, dx: number, dy: number): Box {
	return { x1: box.x1 + dx, y1: box.y1 + dy, x2: box.x2 + dx, y2: box.y2 + dy };
}

/** Resizes `box` around its center so that its corner, rotated by `rotation` degrees, follows `pointer`. */
export function resizeAround(box: Box, rotation: number, pointer: Point): Box {
	const center = centerOf(box);
	const angle = (-rotation * Math.PI) / 180;
	const dx = pointer.x - center.x;
	const dy = pointer.y - center.y;
	const halfWidth = Math.max(MIN_SIDE / 2, Math.abs(dx * Math.cos(angle) - dy * Math.sin(angle)));
	const halfHeight = Math.max(MIN_SIDE / 2, Math.abs(dx * Math.sin(angle) + dy * Math.cos(angle)));
	return {
		x1: center.x - halfWidth,
		y1: center.y - halfHeight,
		x2: center.x + halfWidth,
		y2: center.y + halfHeight
	};
}

/** The rotation, in degrees clockwise, that points the handle above `box` at `pointer`. */
export function rotationTowards(box: Box, pointer: Point): number {
	const center = centerOf(box);
	const degrees = (Math.atan2(pointer.y - center.y, pointer.x - center.x) * 180) / Math.PI + 90;
	const normalized = ((degrees + 540) % 360) - 180;
	return Math.abs(normalized) < SNAP_DEGREES ? 0 : Math.round(normalized);
}

/** The box two corners span, in either order. */
export function spanBox(a: Point, b: Point): Box {
	return {
		x1: Math.min(a.x, b.x),
		y1: Math.min(a.y, b.y),
		x2: Math.max(a.x, b.x),
		y2: Math.max(a.y, b.y)
	};
}
