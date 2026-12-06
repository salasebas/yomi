import { describe, expect, test } from 'bun:test';
import type { PageRegion } from '../pipeline';
import { layoutPage } from './draw';
import { automaticLettering } from './lettering';

/** Every character is as wide as the font size, like a monospace font. */
const monospace = {
	font: '',
	measureText(text: string) {
		const size = Number.parseFloat(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? '0');
		return { width: [...text].length * size };
	}
};

function bubble(x1: number, translation: string): PageRegion {
	const box = { x1, y1: 0, x2: x1 + 100, y2: 100 };
	return { kind: 'bubble', bubble: box, texts: [box], source: 'あ', translation };
}

describe('layoutPage', () => {
	test('sets a placed translation inside the area the user gave it', () => {
		const region = bubble(0, 'Hello there friend');
		const area = { x1: 0, y1: 0, x2: 30, y2: 100 };
		const placed = { ...region, lettering: { ...automaticLettering(region), area } };
		const [set] = layoutPage(monospace, { width: 300, height: 300, regions: [placed] }, 'Test');
		const layout = set?.layout;
		if (!layout) throw new Error('No layout');
		expect(layout.lines.every((line) => [...line].length * layout.fontSize <= 30)).toBe(true);
		expect(layout.lines.length).toBeGreaterThan(1);
	});

	test('draws a region on a higher layer after the ones below it', () => {
		const first = bubble(0, 'First');
		const front = { ...first, lettering: { ...automaticLettering(first), layer: 1 } };
		const second = bubble(200, 'Second');
		const back = { ...second, lettering: { ...automaticLettering(second), layer: -1 } };
		const third = bubble(400, 'Third');
		const order = layoutPage(
			monospace,
			{ width: 600, height: 300, regions: [front, back, third] },
			'Test'
		);
		expect(order.map(({ region }) => region.translation)).toEqual(['Second', 'Third', 'First']);
	});
});
