import { describe, expect, test } from 'bun:test';
import type { PageRegion } from '../pipeline';
import { layoutPage, type LetteringStyle } from './draw';
import { letteringOf } from './lettering';

/** Every character is as wide as the font size, like a monospace font. */
const monospace = {
	font: '',
	measureText(text: string) {
		const size = Number.parseFloat(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? '0');
		return { width: [...text].length * size };
	}
};

const style: LetteringStyle = {
	fontFamily: 'Test',
	fontWeight: 700,
	minFontSize: 0,
	uppercase: false,
	outlineWidth: 0.22
};

function bubble(translation: string, side: number): PageRegion {
	const box = { x1: 0, y1: 0, x2: side, y2: side };
	return { kind: 'bubble', bubble: box, texts: [box], source: 'あ', translation };
}

describe('layoutPage', () => {
	test('letters the translation in capitals when the style asks for them', () => {
		const page = { width: 300, height: 300, regions: [bubble('¿Qué pasó?', 200)] };
		const [set] = layoutPage(monospace, page, { ...style, uppercase: true });
		expect(set?.layout.lines.join(' ')).toBe('¿QUÉ PASÓ?');
		expect(set?.region.translation).toBe('¿Qué pasó?');
	});

	test('never sets a translation below the minimum size, even past the page maximum', () => {
		const page = { width: 300, height: 300, regions: [bubble('Hi', 200)] };
		const [set] = layoutPage(monospace, page, { ...style, minFontSize: 20 });
		expect(set?.layout.fontSize).toBeGreaterThanOrEqual(20);
	});

	test('sets a placed translation inside the area the user gave it', () => {
		const region = bubble('Hello there friend', 100);
		const area = { x1: 0, y1: 0, x2: 30, y2: 100 };
		const placed = { ...region, lettering: { ...letteringOf(region), area } };
		const [set] = layoutPage(monospace, { width: 300, height: 300, regions: [placed] }, style);
		const layout = set?.layout;
		if (!layout) throw new Error('No layout');
		expect(layout.lines.every((line) => [...line].length * layout.fontSize <= 30)).toBe(true);
		expect(layout.lines.length).toBeGreaterThan(1);
	});

	test('draws a region on a higher layer after the ones below it', () => {
		const on = (layer: number, region: PageRegion) => ({
			...region,
			lettering: { ...letteringOf(region), layer }
		});
		const regions = [
			on(1, bubble('First', 100)),
			on(-1, bubble('Second', 100)),
			bubble('Third', 100)
		];
		const order = layoutPage(monospace, { width: 600, height: 300, regions }, style);
		expect(order.map(({ region }) => region.translation)).toEqual(['Second', 'Third', 'First']);
	});
});
