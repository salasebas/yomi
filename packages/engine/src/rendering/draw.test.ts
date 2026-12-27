import { describe, expect, test } from 'bun:test';
import type { PageRegion } from '../pipeline';
import { layoutPage, type LetteringStyle } from './draw';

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

	test('honors the minimum size even when the original lettering is smaller', () => {
		const tiny = { ...bubble('Hi', 200), texts: [{ x1: 94, y1: 94, x2: 106, y2: 106 }] };
		const page = { width: 300, height: 300, regions: [tiny] };
		const [set] = layoutPage(monospace, page, { ...style, minFontSize: 20 });
		expect(set?.layout.fontSize).toBeGreaterThanOrEqual(20);
	});

	const upper: PageRegion = {
		kind: 'bubble',
		bubble: { x1: 60, y1: 0, x2: 280, y2: 250 },
		texts: [
			{ x1: 176, y1: 65, x2: 200, y2: 185 },
			{ x1: 140, y1: 65, x2: 164, y2: 185 }
		],
		source: 'この先は気をつけてね',
		translation: 'Be careful up ahead.'
	};
	const lower: PageRegion = {
		kind: 'bubble',
		bubble: { x1: 0, y1: 240, x2: 160, y2: 480 },
		texts: [{ x1: 68, y1: 312, x2: 92, y2: 408 }],
		source: '行くのか',
		translation: 'Do we go?'
	};

	test('keeps lettering proportional across a page, a crop and a higher resolution capture', () => {
		const small: PageRegion = {
			kind: 'bubble',
			bubble: { x1: 300, y1: 0, x2: 380, y2: 80 },
			texts: [{ x1: 330, y1: 20, x2: 350, y2: 60 }],
			source: 'えっ',
			translation: 'Oh!'
		};
		const regions = [upper, lower, small];
		const full = layoutPage(monospace, { width: 1440, height: 960, regions }, style);
		const crop = layoutPage(monospace, { width: 380, height: 480, regions }, style);
		expect(crop).toEqual(full);
		for (const { layout } of crop) expect(layout.fontSize).toBeGreaterThan(16);

		const doubled: PageRegion = {
			...lower,
			bubble: { x1: 0, y1: 0, x2: 320, y2: 480 },
			texts: [{ x1: 136, y1: 144, x2: 184, y2: 336 }]
		};
		const [capture] = layoutPage(monospace, { width: 320, height: 480, regions: [doubled] }, style);
		if (!capture) throw new Error('Missing lower lobe');
		expect(full[1]?.layout.fontSize).toBe(capture.layout.fontSize / 2);
		expect(full[1]?.layout.lines).toEqual(capture.layout.lines);
	});

	test('a shorter translation in a narrow lobe keeps the scale of the surrounding dialogue', () => {
		const page = { width: 1440, height: 960, regions: [upper, lower] };
		const [ordinary, short] = layoutPage(monospace, page, style);
		if (!short) throw new Error('Missing lower lobe');
		expect(ordinary?.layout.fontSize).toBe(short.layout.fontSize);
		expect(short.layout.lines).toEqual(['Do we', 'go?']);
		const longer = { ...lower, translation: 'Are we going together?' };
		const [, long] = layoutPage(monospace, { ...page, regions: [upper, longer] }, style);
		expect(long?.layout.lines.join(' ')).toBe(longer.translation);
		expect(long?.layout.fontSize).toBeLessThan(short.layout.fontSize);
	});

	test('keeps the original letter size when OCR expands ellipses to dots', () => {
		const page = { width: 1440, height: 960, regions: [lower] };
		const dots = { ...lower, source: 'でも......' };
		const [plain] = layoutPage(monospace, page, style);
		const [paused] = layoutPage(monospace, { ...page, regions: [dots] }, style);
		expect(paused?.layout).toEqual(plain?.layout);
	});

	test('keeps larger source lettering prominent', () => {
		const shout = {
			...lower,
			source: '止',
			texts: [{ x1: 50, y1: 330, x2: 110, y2: 390 }],
			translation: 'No'
		};
		const [ordinary, loud] = layoutPage(
			monospace,
			{ width: 1440, height: 960, regions: [upper, shout] },
			style
		);
		if (!ordinary) throw new Error('Missing upper lobe');
		expect(loud?.layout.fontSize).toBeGreaterThan(ordinary.layout.fontSize);
	});
});
