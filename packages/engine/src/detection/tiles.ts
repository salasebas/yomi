import type { Box, Size } from '../geometry';

/** The detector trained on tall webtoons split into pieces; longer images are split the same way. */
const MAX_ASPECT = 2;
const TILE_OVERLAP = 0.2;

/** Splits a long image into overlapping tiles no longer than `MAX_ASPECT` times their width. */
export function tiles(size: Size): Box[] {
	const vertical = size.height >= size.width;
	const short = vertical ? size.width : size.height;
	const long = vertical ? size.height : size.width;
	if (long <= short * MAX_ASPECT) return [{ x1: 0, y1: 0, x2: size.width, y2: size.height }];
	const length = short * (MAX_ASPECT - TILE_OVERLAP);
	const step = length * (1 - TILE_OVERLAP);
	const count = Math.ceil((long - length) / step) + 1;
	return Array.from({ length: count }, (_, index) => {
		const start = Math.min(index * step, long - length);
		return vertical
			? { x1: 0, y1: start, x2: size.width, y2: start + length }
			: { x1: start, y1: 0, x2: start + length, y2: size.height };
	});
}
