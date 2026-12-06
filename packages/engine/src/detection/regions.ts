import {
	area,
	boxHeight,
	boxWidth,
	coverage,
	intersection,
	iou,
	union,
	type Box
} from '../geometry';
import type { SourceLanguage } from '../translation/languages';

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

/** Which way the panels and bubbles of a row follow each other. */
export type ReadingDirection = 'rtl' | 'ltr';

const DUPLICATE_IOU = 0.5;
const DUPLICATE_COVERAGE = 0.85;
const TEXT_IN_BUBBLE = 0.5;

function isText(detection: Detection): boolean {
	return detection.kind !== 'bubble';
}

/**
 * Removes overlapping detections of the same thing, keeping the highest score. A text box the
 * detector marks both inside and outside a bubble is one text, so it is read once.
 */
export function suppressDuplicates(detections: readonly Detection[]): Detection[] {
	const kept: Detection[] = [];
	for (const detection of [...detections].sort((a, b) => b.score - a.score)) {
		const duplicate = kept.some(
			(other) =>
				isText(other) === isText(detection) &&
				(iou(other.box, detection.box) > DUPLICATE_IOU ||
					coverage(detection.box, other.box) > DUPLICATE_COVERAGE)
		);
		if (!duplicate) kept.push(detection);
	}
	return kept;
}

function regionBox(region: TextRegion): Box {
	return region.kind === 'bubble' ? region.bubble : region.texts.reduce(union);
}

/**
 * How a page in `language` reads. Manga reads right to left and Korean comics left to right.
 * Chinese comics read right to left where their text runs in vertical columns, as in Taiwan and
 * Hong Kong, and left to right where it runs in horizontal lines.
 */
export function readingDirection(
	language: SourceLanguage,
	detections: readonly Detection[]
): ReadingDirection {
	switch (language) {
		case 'ja':
			return 'rtl';
		case 'ko':
			return 'ltr';
		case 'zh': {
			const texts = detections.filter(isText);
			const vertical = texts.filter(({ box }) => boxHeight(box) > boxWidth(box)).length;
			return vertical > texts.length / 2 ? 'rtl' : 'ltr';
		}
		default: {
			const unknown: never = language;
			throw new Error(`No reading direction for ${String(unknown)}`);
		}
	}
}

/**
 * Sorts regions in reading order: rows from top to bottom, and inside a row in `direction`. A
 * region joins the current row when at least half of its height overlaps the row.
 */
export function sortReadingOrder<T>(
	items: readonly T[],
	boxOf: (item: T) => Box,
	direction: ReadingDirection
): T[] {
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
	return rows.flatMap((row) =>
		row.items.sort((a, b) =>
			direction === 'rtl' ? boxOf(b).x2 - boxOf(a).x2 : boxOf(a).x1 - boxOf(b).x1
		)
	);
}

/** Groups text boxes by the bubble that holds them and orders the result for reading. */
export function buildRegions(
	detections: readonly Detection[],
	direction: ReadingDirection
): TextRegion[] {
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
		texts: sortReadingOrder(texts, (box) => box, direction)
	}));
	return sortReadingOrder([...inBubbles, ...free], regionBox, direction);
}
