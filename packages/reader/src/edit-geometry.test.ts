import { expect, test } from 'bun:test';
import { centerOf, resizeAround, rotationTowards } from './edit-geometry';

const box = { x1: 100, y1: 100, x2: 200, y2: 140 };

test('resizing an upright bubble puts its corner under the pointer', () => {
	expect(resizeAround(box, 0, { x: 230, y: 150 })).toEqual({ x1: 70, y1: 90, x2: 230, y2: 150 });
});

test('resizing a rotated bubble puts its rotated corner under the pointer', () => {
	const pointer = { x: 190, y: 200 };
	const resized = resizeAround(box, 30, pointer);
	const center = centerOf(resized);
	expect(center).toEqual(centerOf(box));
	const [dx, dy] = [resized.x2 - center.x, resized.y2 - center.y];
	const angle = Math.PI / 6;
	expect(center.x + dx * Math.cos(angle) - dy * Math.sin(angle)).toBeCloseTo(pointer.x);
	expect(center.y + dx * Math.sin(angle) + dy * Math.cos(angle)).toBeCloseTo(pointer.y);
});

test.each([
	['above', { x: 150, y: 0 }, 0],
	['almost above', { x: 153, y: 0 }, 0],
	['to the right', { x: 300, y: 120 }, 90],
	['to the left', { x: 0, y: 120 }, -90]
])('a rotation handle dragged %s the bubble turns it', (_where, pointer, degrees) => {
	expect(rotationTowards(box, pointer)).toBe(degrees);
});
