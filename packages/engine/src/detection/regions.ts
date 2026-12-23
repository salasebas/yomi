import { area, boxHeight, coverage, intersection, iou, union, type Box } from '../geometry';

export type DetectionKind = 'bubble' | 'text_bubble' | 'text_free';

export interface Detection {
	readonly kind: DetectionKind;
	readonly box: Box;
	readonly score: number;
}

/**
 * Text the page reads as one unit: the text inside one speech bubble, or one block of text
 * outside bubbles. `texts` holds the detected text boxes in reading order.
 */
export type TextRegion =
	| { readonly kind: 'bubble'; readonly bubble: Box; readonly texts: readonly Box[] }
	| { readonly kind: 'free'; readonly texts: readonly Box[] };

const DUPLICATE_IOU = 0.5;
const DUPLICATE_COVERAGE = 0.85;
const TEXT_IN_BUBBLE = 0.5;

const isText = (detection: Detection): boolean => detection.kind !== 'bubble';

function holds(outer: Detection, inner: Detection): boolean {
	return coverage(inner.box, outer.box) > DUPLICATE_COVERAGE;
}

function isDuplicate(kept: Detection, candidate: Detection): boolean {
	if (isText(kept) !== isText(candidate)) return false;
	return (
		iou(kept.box, candidate.box) > DUPLICATE_IOU ||
		holds(kept, candidate) ||
		(isText(kept) && holds(candidate, kept))
	);
}

function replaces(candidate: Detection, kept: Detection): boolean {
	return isText(candidate) && holds(candidate, kept) && !holds(kept, candidate);
}

/**
 * Keeps one detection of each bubble or text the detector reported more than once. The best score
 * wins, except that a text box replaces the lower-scored boxes it holds, so the box of a whole
 * bill beats the box of its title. `text_bubble` and `text_free` box the same text, so they
 * duplicate each other.
 */
export function suppressDuplicates(detections: readonly Detection[]): Detection[] {
	let kept: Detection[] = [];
	for (const candidate of [...detections].sort((a, b) => b.score - a.score)) {
		const duplicates = kept.filter((other) => isDuplicate(other, candidate));
		if (duplicates.every((other) => replaces(candidate, other))) {
			kept = [...kept.filter((other) => !duplicates.includes(other)), candidate];
		}
	}
	return kept.sort((a, b) => b.score - a.score);
}

function regionBox(region: TextRegion): Box {
	return region.kind === 'bubble' ? region.bubble : region.texts.reduce(union);
}

/**
 * Sorts regions the way a manga page reads: rows from top to bottom, and inside a row from right
 * to left. A region joins the current row when at least half of its height overlaps the row.
 */
export function sortReadingOrder<T>(items: readonly T[], boxOf: (item: T) => Box): T[] {
	const rows: { top: number; bottom: number; items: T[] }[] = [];
	const byTop = [...items].sort((a, b) => boxOf(a).y1 - boxOf(b).y1);
	for (const item of byTop) {
		const box = boxOf(item);
		const row = rows.at(-1);
		const overlap = row ? Math.min(row.bottom, box.y2) - Math.max(row.top, box.y1) : 0;
		if (row && overlap >= boxHeight(box) / 2) {
			row.items.push(item);
			row.bottom = Math.max(row.bottom, box.y2);
		} else {
			rows.push({ top: box.y1, bottom: box.y2, items: [item] });
		}
	}
	return rows.flatMap((row) => row.items.sort((a, b) => boxOf(b).x2 - boxOf(a).x2));
}

/** Where `region` belongs among `regions`, which are in reading order, so it keeps that order. */
export function readingIndex(regions: readonly TextRegion[], region: TextRegion): number {
	return sortReadingOrder([...regions, region], regionBox).indexOf(region);
}

/** Groups text boxes by the bubble that holds them and orders the result for reading. */
export function buildRegions(detections: readonly Detection[]): TextRegion[] {
	const bubbles = detections.filter((detection) => detection.kind === 'bubble');
	const textsByBubble = new Map<Detection, Box[]>();
	const free: TextRegion[] = [];

	for (const text of detections) {
		if (text.kind === 'bubble') continue;
		let best: Detection | undefined;
		let bestCoverage = TEXT_IN_BUBBLE;
		for (const bubble of bubbles) {
			const share = coverage(text.box, bubble.box);
			const tighter =
				best !== undefined && share === bestCoverage && area(bubble.box) < area(best.box);
			if (share > bestCoverage || tighter) {
				best = bubble;
				bestCoverage = share;
			}
		}
		if (best) {
			textsByBubble.set(best, [
				...(textsByBubble.get(best) ?? []),
				intersection(text.box, best.box)
			]);
		} else {
			free.push({ kind: 'free', texts: [text.box] });
		}
	}

	const inBubbles: TextRegion[] = [...textsByBubble].map(([bubble, texts]) => ({
		kind: 'bubble',
		bubble: bubble.box,
		texts: sortReadingOrder(texts, (box) => box)
	}));
	return sortReadingOrder([...inBubbles, ...free], regionBox);
}
