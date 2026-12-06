import { boxHeight, boxWidth, union, type Box } from '../geometry';

/** PaddleOCR's `DBPostProcess` settings for PP-OCRv5's text detector, from its `inference.yml`. */
const PIXEL_THRESHOLD = 0.3;
const BOX_THRESHOLD = 0.6;
const UNCLIP_RATIO = 1.5;
const MIN_SIDE = 3;

/** A line taller than this share of its width is vertical text, as PaddleOCR decides it. */
export const VERTICAL_RATIO = 1.5;

/** A text probability map, row-major, one score per pixel. */
export interface ProbabilityMap {
	readonly width: number;
	readonly height: number;
	readonly data: Float32Array;
}

/**
 * Text lines in a probability map from a DB text detector: each connected area above the pixel
 * threshold whose mean score passes the box threshold, grown by the unclip distance the way
 * PaddleOCR grows it. The mean covers the area's own pixels, as PaddleOCR's `slow` score mode
 * does: the mean over its bounding box drops short lines, such as `음...`. Boxes are
 * axis-aligned, in map pixels.
 */
export function findLines(map: ProbabilityMap): Box[] {
	const { width, height, data } = map;
	const labels = new Int32Array(width * height);
	const stack: number[] = [];
	const lines: Box[] = [];
	let next = 0;
	for (let start = 0; start < data.length; start++) {
		if (labels[start] !== 0 || (data[start] ?? 0) <= PIXEL_THRESHOLD) continue;
		next += 1;
		labels[start] = next;
		stack.push(start);
		let x1 = width;
		let y1 = height;
		let x2 = 0;
		let y2 = 0;
		let sum = 0;
		let count = 0;
		while (stack.length > 0) {
			const index = stack.pop() ?? 0;
			sum += data[index] ?? 0;
			count += 1;
			const x = index % width;
			const y = (index - x) / width;
			x1 = Math.min(x1, x);
			y1 = Math.min(y1, y);
			x2 = Math.max(x2, x + 1);
			y2 = Math.max(y2, y + 1);
			for (let dy = -1; dy <= 1; dy++) {
				for (let dx = -1; dx <= 1; dx++) {
					const nx = x + dx;
					const ny = y + dy;
					if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
					const neighbor = ny * width + nx;
					if (labels[neighbor] === 0 && (data[neighbor] ?? 0) > PIXEL_THRESHOLD) {
						labels[neighbor] = next;
						stack.push(neighbor);
					}
				}
			}
		}
		const box = { x1, y1, x2, y2 };
		if (Math.min(boxWidth(box), boxHeight(box)) < MIN_SIDE) continue;
		if (sum / count < BOX_THRESHOLD) continue;
		lines.push(unclip(box, { width, height }));
	}
	return lines;
}

/** Grows a shrunk text kernel back to the text, by area × ratio / perimeter on every side. */
function unclip(box: Box, size: { width: number; height: number }): Box {
	const width = boxWidth(box);
	const height = boxHeight(box);
	const distance = (width * height * UNCLIP_RATIO) / (2 * (width + height));
	return {
		x1: Math.max(0, box.x1 - distance),
		y1: Math.max(0, box.y1 - distance),
		x2: Math.min(size.width, box.x2 + distance),
		y2: Math.min(size.height, box.y2 + distance)
	};
}

export function isVertical(box: Box): boolean {
	return boxHeight(box) >= VERTICAL_RATIO * boxWidth(box);
}

/**
 * Orders the lines of one text box for reading, joining pieces of the same line. Horizontal
 * lines read from top to bottom; vertical ones, as in Chinese and Japanese, from right to left.
 * Neighboring lines that overlap after unclipping split the overlap at its middle, so no line
 * holds part of the next. Each line then grows by its thickness at both ends, within `bounds`,
 * so marks the detector drops, such as the dots of an ellipsis, stay inside it.
 */
export function orderLines(lines: readonly Box[], bounds: Box): Box[] {
	const vertical = lines.filter(isVertical).length * 2 > lines.length;
	const start = (box: Box) => (vertical ? box.x1 : box.y1);
	const end = (box: Box) => (vertical ? box.x2 : box.y2);
	const merged: Box[] = [];
	for (const line of [...lines].sort((a, b) => start(a) - start(b))) {
		const previous = merged.at(-1);
		const overlap = previous
			? Math.min(end(previous), end(line)) - Math.max(start(previous), start(line))
			: 0;
		const thinner = previous
			? Math.min(end(previous) - start(previous), end(line) - start(line))
			: 0;
		if (previous && overlap >= thinner / 2) merged[merged.length - 1] = union(previous, line);
		else merged.push(line);
	}
	const ordered = merged.map((line, index) => {
		const before = merged[index - 1];
		const after = merged[index + 1];
		const from = before ? Math.max(start(line), (end(before) + start(line)) / 2) : start(line);
		const to = after ? Math.min(end(line), (end(line) + start(after)) / 2) : end(line);
		const thickness = end(line) - start(line);
		return vertical
			? {
					x1: from,
					x2: to,
					y1: Math.max(bounds.y1, line.y1 - thickness),
					y2: Math.min(bounds.y2, line.y2 + thickness)
				}
			: {
					x1: Math.max(bounds.x1, line.x1 - thickness),
					x2: Math.min(bounds.x2, line.x2 + thickness),
					y1: from,
					y2: to
				};
	});
	return vertical ? ordered.reverse() : ordered;
}
