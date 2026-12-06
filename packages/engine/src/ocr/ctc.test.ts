import { describe, expect, test } from 'bun:test';
import { decodeCtc, parseCtcLabels } from './ctc';

describe('parseCtcLabels', () => {
	test('puts the blank first and the space last around the dictionary, as CTCLabelDecode does', () => {
		const yaml = [
			'Global:',
			'  model_name: PP-OCRv5_mobile_rec',
			'PostProcess:',
			'  name: CTCLabelDecode',
			'  character_dict:',
			'  - 一',
			"  - '0'",
			"  - ''''",
			"  - '#'"
		].join('\n');
		expect(parseCtcLabels(yaml)).toEqual(['', '一', '0', "'", '#', ' ']);
	});
});

describe('decodeCtc', () => {
	const labels = ['', '안', '돼', '!', ' '];
	function scores(best: readonly number[]): Float32Array {
		const rows = new Float32Array(best.length * labels.length);
		best.forEach((label, step) => (rows[step * labels.length + label] = 1));
		return rows;
	}

	test('collapses repeats, drops blanks and keeps a repeat separated by a blank', () => {
		expect(decodeCtc(scores([1, 1, 0, 4, 2, 2, 0, 3, 0, 3]), labels)).toBe('안 돼!!');
	});

	test('trims the space a line starts or ends with', () => {
		expect(decodeCtc(scores([4, 1, 4]), labels)).toBe('안');
	});
});
