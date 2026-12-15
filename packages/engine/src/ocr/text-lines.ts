import { boxHeight, boxWidth, type Box } from '../geometry';
import { readPixels, type PixelSource, type RgbaImage } from '../image';
import { textStrokes } from '../inpainting/mask';

const ELONGATED_RATIO = 1.5;
const FAINT_SHARE = 0.1;
const LETTER_GAP_SHARE = 0.15;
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

/** Orders columns right to left and rows top to bottom. A single broad band opposite several separated lines can be staggered lettering. */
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
	const elongated = Math.max(width, height) >= ELONGATED_RATIO * Math.min(width, height);
	const columnLines = lineRuns(inkedRuns(columns, 0));
	const rowLines = lineRuns(inkedRuns(rows, 0));
	const hasColumns = columnLines.length > 1;
	const hasRows = rowLines.length > 1;
	let vertical = height >= width;
	if (!elongated) {
		if (hasColumns !== hasRows) vertical = hasColumns;
		else if (rowRuns !== columnRuns) vertical = rowRuns > columnRuns;
	}

	const isInk = vertical
		? (across: number, along: number) => strokes[along * width + across] === 1
		: (across: number, along: number) => strokes[across * width + along] === 1;
	const alongSize = vertical ? height : width;
	const lines = (vertical ? columnLines : rowLines).flatMap((run) => {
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
	let used = 0;
	let start = 0;
	return lengths.map((length, index) => {
		used += length;
		const boundary = Math.round((used / total) * letters.length);
		const reserved = (lengths.length - index - 1) * minimum;
		const end = Math.min(letters.length - reserved, Math.max(start + minimum, boundary));
		const line = letters.slice(start, end).join('');
		start = end;
		return line;
	});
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
