import { boxHeight, boxWidth, type Box } from '../geometry';
import { readPixels, type PixelSource, type RgbaImage } from '../image';
import { textStrokes } from '../inpainting/mask';

/** When telling the direction, a row or column with less ink than this share of the fullest one counts as blank. */
const FAINT_SHARE = 0.1;
/** A gap narrower than this share of the thickest line splits a letter, not two lines. */
const LETTER_GAP_SHARE = 0.15;
/** A line thinner than this share of the thickest one is furigana, half as wide as the text, or noise. */
const THIN_LINE_SHARE = 0.6;

/** The lines of the text in one text box. */
export interface TextLines {
	readonly vertical: boolean;
	/** The ink of each line in the box's pixels, in reading order. */
	readonly lines: readonly Box[];
}

interface Run {
	readonly start: number;
	readonly end: number;
}

/** The runs of entries of `profile` that hold more ink than `floor`. */
function inkedRuns(profile: Uint32Array, floor: number): Run[] {
	const runs: Run[] = [];
	let start: number | undefined;
	for (const [index, ink] of profile.entries()) {
		if (ink > floor) start ??= index;
		else if (start !== undefined) {
			runs.push({ start, end: index });
			start = undefined;
		}
	}
	if (start !== undefined) runs.push({ start, end: profile.length });
	return runs;
}

const thickness = (run: Run) => run.end - run.start;

/** Joins the runs a narrow gap splits, then drops the runs too thin to be a line of the text. */
function lineRuns(runs: readonly Run[]): Run[] {
	const thickest = Math.max(0, ...runs.map(thickness));
	const joined: Run[] = [];
	for (const run of runs) {
		const previous = joined.at(-1);
		if (previous && run.start - previous.end < thickest * LETTER_GAP_SHARE) {
			joined[joined.length - 1] = { start: previous.start, end: run.end };
		} else {
			joined.push(run);
		}
	}
	const thickestLine = Math.max(0, ...joined.map(thickness));
	return joined.filter((run) => thickness(run) >= thickestLine * THIN_LINE_SHARE);
}

/**
 * Finds the lines of the text in one text box, whose pixels are `pixels`. A line leaves a blank
 * gap between nearly every two of its letters, while a block leaves one between each two of its
 * lines, and the lines of a bubble hold more letters than the bubble holds lines. So the text runs
 * along the axis with more blank gaps, and along the longer side of its box when both have as
 * many. Vertical lines read from right to left, horizontal ones from top to bottom.
 */
export function findTextLines(pixels: RgbaImage): TextLines {
	const { width, height } = pixels;
	const strokes = textStrokes(pixels, { x1: 0, y1: 0, x2: width, y2: height }, 0).data;
	const columns = new Uint32Array(width);
	const rows = new Uint32Array(height);
	strokes.forEach((isStroke, index) => {
		if (!isStroke) return;
		const x = index % width;
		const y = Math.floor(index / width);
		columns[x] = (columns[x] ?? 0) + 1;
		rows[y] = (rows[y] ?? 0) + 1;
	});
	const columnRuns = inkedRuns(columns, Math.max(...columns) * FAINT_SHARE).length;
	const rowRuns = inkedRuns(rows, Math.max(...rows) * FAINT_SHARE).length;
	const vertical = rowRuns === columnRuns ? height >= width : rowRuns > columnRuns;

	const isInk = vertical
		? (across: number, along: number) => strokes[along * width + across] === 1
		: (across: number, along: number) => strokes[across * width + along] === 1;
	const alongSize = vertical ? height : width;
	const lines = lineRuns(inkedRuns(vertical ? columns : rows, 0)).flatMap((run) => {
		let first = alongSize;
		let last = -1;
		for (let along = 0; along < alongSize; along++) {
			for (let across = run.start; across < run.end; across++) {
				if (!isInk(across, along)) continue;
				first = Math.min(first, along);
				last = along;
				break;
			}
		}
		if (last < first) return [];
		return [
			vertical
				? { x1: run.start, y1: first, x2: run.end, y2: last + 1 }
				: { x1: first, y1: run.start, x2: last + 1, y2: run.end }
		];
	});
	return { vertical, lines: vertical ? lines.reverse() : lines };
}

/**
 * Splits `text` across lines whose lengths along their direction are `lengths`, giving each line
 * a share of the letters in proportion to its length, so each letter lands near the letter of the
 * image it reads. Every line gets at least one letter while there are letters enough.
 */
export function splitAcrossLines(text: string, lengths: readonly number[]): string[] {
	const letters = [...text];
	const total = lengths.reduce((sum, length) => sum + length, 0);
	if (lengths.length === 0 || total === 0) return [text];
	const minimum = letters.length >= lengths.length ? 1 : 0;
	const spare = letters.length - minimum * lengths.length;
	const exact = lengths.map((length) => (spare * length) / total);
	const counts = exact.map((share) => minimum + Math.floor(share));
	const left = letters.length - counts.reduce((sum, count) => sum + count, 0);
	const byRemainder = exact
		.map((share, index) => ({ index, remainder: share - Math.floor(share) }))
		.sort((a, b) => b.remainder - a.remainder);
	for (const { index } of byRemainder.slice(0, left)) counts[index] = (counts[index] ?? 0) + 1;
	let next = 0;
	return counts.map((count) => letters.slice(next, (next += count)).join(''));
}

export interface ReadLine {
	readonly box: Box;
	readonly vertical: boolean;
	readonly text: string;
}

/** Places OCR text on its printed lines. Older saved pages have one string for all boxes in a bubble. */
export function locateSource(image: PixelSource, boxes: readonly Box[], text: string): ReadLine[] {
	if (!text) return [];
	const positions = boxes.flatMap((box) => {
		const { vertical, lines } = findTextLines(readPixels(image, box));
		if (!lines.length) return [{ box, vertical }];
		return lines.map((line) => ({
			vertical,
			box: {
				x1: box.x1 + line.x1,
				y1: box.y1 + line.y1,
				x2: box.x1 + line.x2,
				y2: box.y1 + line.y2
			}
		}));
	});
	const parts = splitAcrossLines(
		text,
		positions.map(({ box, vertical }) => (vertical ? boxHeight(box) : boxWidth(box)))
	);
	return positions.flatMap((position, index) => {
		const part = parts[index];
		return part ? [{ ...position, text: part }] : [];
	});
}
