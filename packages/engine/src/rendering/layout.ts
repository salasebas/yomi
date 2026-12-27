import type { TextRegion } from '../detection/regions';
import type { PageRegion } from '../pipeline';
import {
	area,
	boxHeight,
	boxWidth,
	expand,
	intersection,
	scaleAround,
	union,
	type Box,
	type Size
} from '../geometry';

/** Width of `text` set at `fontSize` pixels. */
export type Measure = (text: string, fontSize: number) => number;

export interface TextLayout {
	readonly fontSize: number;
	readonly lineHeight: number;
	readonly lines: readonly string[];
}

export const LINE_HEIGHT = 1.15;
/** The largest rectangle inside an ellipse spans 1/√2 of each axis; bubbles are a bit squarer. */
const BUBBLE_INTERIOR = 0.78;
const FREE_TEXT_MARGIN = 0.06;
/** Vertical Japanese sits in tall, narrow columns; horizontal text needs a wider area. */
const FREE_TEXT_MIN_ASPECT = 0.5;

/** Where the translation of a region is drawn: the inside of its bubble, or around free text. */
export function textArea(region: TextRegion): Box {
	const texts = region.texts.reduce(union);
	if (region.kind === 'free') {
		const area = expand(texts, Math.min(boxWidth(texts), boxHeight(texts)) * FREE_TEXT_MARGIN);
		const widen = Math.max(0, boxHeight(area) * FREE_TEXT_MIN_ASPECT - boxWidth(area)) / 2;
		return { ...area, x1: area.x1 - widen, x2: area.x2 + widen };
	}
	return intersection(union(scaleAround(region.bubble, BUBBLE_INTERIOR), texts), region.bubble);
}

export function fontRange(
	region: PageRegion,
	page: Size,
	floor: number
): { min: number; max: number } {
	if (region.kind === 'free') {
		return { min: Math.max(6, page.width / 110, floor), max: Math.max(12, page.width / 30) };
	}
	const source = region.source.replace(/\s/g, '').replace(/\.{3}/g, '…');
	const characters = [...source].length;
	const textBoxArea = region.texts.reduce((sum, box) => sum + area(box), 0);
	const sourceSize = Math.sqrt(textBoxArea / Math.max(1, characters));
	return { min: Math.max(6, floor), max: sourceSize };
}

/** Splits a word that is wider than a line between characters, ending each piece with `hyphen`. */
function breakWord(
	word: string,
	hyphen: string,
	width: number,
	fontSize: number,
	measure: Measure
): string[] {
	const pieces: string[] = [];
	let piece = '';
	for (const character of word) {
		if (piece && measure(`${piece}${character}${hyphen}`, fontSize) > width) {
			pieces.push(`${piece}${hyphen}`);
			piece = character;
		} else {
			piece += character;
		}
	}
	return piece ? [...pieces, piece] : pieces;
}

/**
 * Wraps `text` into lines no wider than `width`. Words longer than a line are hyphenated; text
 * without spaces, such as Japanese, wraps between characters.
 */
export function wrapText(
	text: string,
	width: number,
	fontSize: number,
	measure: Measure
): string[] {
	const lines: string[] = [];
	for (const paragraph of text.split('\n')) {
		const hyphen = /\p{Script=Latin}/u.test(paragraph) ? '-' : '';
		const words = paragraph.split(/\s+/).filter(Boolean);
		let line = '';
		for (const word of words) {
			const candidate = line ? `${line} ${word}` : word;
			if (measure(candidate, fontSize) <= width) {
				line = candidate;
				continue;
			}
			if (line) lines.push(line);
			if (measure(word, fontSize) <= width) {
				line = word;
				continue;
			}
			const pieces = breakWord(word, hyphen, width, fontSize, measure);
			line = pieces.pop() ?? '';
			lines.push(...pieces);
		}
		if (line) lines.push(line);
	}
	return lines;
}

/** Whether every word fits on a line, so wrapping never splits one. Text without spaces, such as Japanese, wraps between characters anyway. */
function wordsFit(text: string, width: number, fontSize: number, measure: Measure): boolean {
	if (!/\p{Script=Latin}/u.test(text)) return true;
	return text.split(/\s+/).every((word) => measure(word, fontSize) <= width);
}

/**
 * The largest font size, stepping down from `maxFontSize`, at which the wrapped text fits `area`
 * without splitting a word. When even `minFontSize` overflows, the text is set at `minFontSize`
 * anyway, splitting words where it must.
 */
export function fitText(input: {
	text: string;
	area: Box;
	measure: Measure;
	minFontSize: number;
	maxFontSize: number;
}): TextLayout {
	const width = boxWidth(input.area);
	const height = boxHeight(input.area);
	const step = Math.max(0.5, input.maxFontSize / 40);
	let fontSize = Math.min(input.maxFontSize, height);
	for (; fontSize > input.minFontSize; fontSize -= step) {
		if (!wordsFit(input.text, width, fontSize, input.measure)) continue;
		const lines = wrapText(input.text, width, fontSize, input.measure);
		const fitsWidth = lines.every((line) => input.measure(line, fontSize) <= width);
		if (fitsWidth && lines.length * fontSize * LINE_HEIGHT <= height) {
			return { fontSize, lineHeight: fontSize * LINE_HEIGHT, lines };
		}
	}
	fontSize = input.minFontSize;
	return {
		fontSize,
		lineHeight: fontSize * LINE_HEIGHT,
		lines: wrapText(input.text, width, fontSize, input.measure)
	};
}
