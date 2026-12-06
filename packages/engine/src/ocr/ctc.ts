import { parse } from 'yaml';
import { z } from 'zod';

const RecognizerConfig = z.object({
	PostProcess: z.object({
		name: z.literal('CTCLabelDecode'),
		character_dict: z.array(z.coerce.string())
	})
});

/**
 * The CTC labels of a PaddleOCR recognizer from its `inference.yml`: the blank at 0, the
 * dictionary, and a space last, as PaddleOCR's `CTCLabelDecode` builds them.
 */
export function parseCtcLabels(inferenceYaml: string): string[] {
	const config = RecognizerConfig.parse(parse(inferenceYaml));
	return ['', ...config.PostProcess.character_dict, ' '];
}

/**
 * Greedy CTC decoding of one line: the best label at each step, with repeats collapsed and
 * blanks dropped. `scores` holds `steps` rows of `labels.length` scores.
 */
export function decodeCtc(scores: Float32Array, labels: readonly string[]): string {
	const steps = scores.length / labels.length;
	let text = '';
	let previous = 0;
	for (let step = 0; step < steps; step++) {
		const row = scores.subarray(step * labels.length, (step + 1) * labels.length);
		let best = 0;
		for (let label = 1; label < row.length; label++) {
			if ((row[label] ?? 0) > (row[best] ?? 0)) best = label;
		}
		if (best !== 0 && best !== previous) text += labels[best] ?? '';
		previous = best;
	}
	return text.trim();
}
