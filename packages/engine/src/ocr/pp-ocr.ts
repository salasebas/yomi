import { boxHeight, boxWidth, clampToImage, expand, type Box } from '../geometry';
import type { ExecutionProvider } from '../gpu';
import { readRegion, type PixelSource } from '../image';
import { PP_OCR_LINES, ppOcr, type PpOcrLanguage } from '../models';
import { createSession, ort } from '../onnx';
import { loadModel, type ModelDefinition, type ProgressListener } from '../storage/model-store';
import { LINE_SEPARATORS } from '../translation/languages';
import { decodeCtc, parseCtcLabels } from './ctc';
import { findLines, isVertical, orderLines } from './lines';

/**
 * The detector's input sides, from the text detection settings of PaddleX's OCR pipeline: the
 * shorter side grows to at least 64 pixels, the longer side stays within 4,000, and both round to
 * a multiple of 32. A 30-pixel caption read at 32 pixels high finds no line.
 */
const DETECTOR_MIN_SIDE = 64;
const DETECTOR_MAX_SIDE = 4000;
const DETECTOR_STRIDE = 32;
/** PaddleOCR's ImageNet normalization, applied to channels in BGR order as it reads images. */
const DETECTOR_MEAN = [0.485, 0.456, 0.406] as const;
const DETECTOR_STD = [0.229, 0.224, 0.225] as const;
/** Room around a text box, as a share of its shorter side, so the detector sees whole strokes. */
const CROP_MARGIN = 0.15;

/** The recognizer's input height and narrowest width, from `RecResizeImg` in its `inference.yml`. */
const LINE_HEIGHT = 48;
const MIN_LINE_WIDTH = 320;
const MAX_LINE_WIDTH = 3200;
/** Lines recognized in one run, padded to the widest. */
const LINE_BATCH = 8;

interface Line {
	readonly box: Box;
	readonly vertical: boolean;
	/** Width after scaling to the recognizer's height, with vertical lines turned on their side. */
	readonly width: number;
}

/**
 * PaddleOCR's PP-OCRv5 for Korean and Chinese: a DB detector splits each text box into lines,
 * and a CTC recognizer reads each line. Vertical lines are turned a quarter counterclockwise,
 * as PaddleOCR turns them.
 */
export class PpOcr {
	private constructor(
		private readonly detector: ort.InferenceSession,
		private readonly recognizer: ort.InferenceSession,
		private readonly labels: readonly string[],
		private readonly separator: string
	) {}

	/**
	 * Loads the line detector, which always runs on WASM, and the recognizer for `language`, which
	 * runs on `provider`. `listen` gives the download listener of each model.
	 */
	static async load(
		language: PpOcrLanguage,
		provider: ExecutionProvider,
		listen: (model: ModelDefinition) => ProgressListener
	): Promise<PpOcr> {
		const recognizerModel = ppOcr(language);
		const [[detector], [recognizer, config]] = await Promise.all([
			loadModel(PP_OCR_LINES, listen(PP_OCR_LINES)),
			loadModel(recognizerModel, listen(recognizerModel))
		]);
		if (!detector || !recognizer || !config) throw new Error('PP-OCRv5 files are missing');
		return new PpOcr(
			await createSession(detector, 'wasm'),
			await createSession(recognizer, provider),
			parseCtcLabels(new TextDecoder().decode(config)),
			LINE_SEPARATORS[language]
		);
	}

	/** Reads every box of a page; a box with several lines reads them in order, joined. */
	async read(image: PixelSource, boxes: readonly Box[]): Promise<string[]> {
		const linesByBox: Line[][] = [];
		for (const box of boxes) linesByBox.push(await this.findLines(image, box));
		const lines = linesByBox.flat();
		const texts = await this.recognize(image, lines);
		let next = 0;
		return linesByBox.map((boxLines) =>
			boxLines
				.map(() => texts[next++] ?? '')
				.filter(Boolean)
				.join(this.separator)
		);
	}

	private async findLines(image: PixelSource, box: Box): Promise<Line[]> {
		const margin = Math.round(CROP_MARGIN * Math.min(boxWidth(box), boxHeight(box)));
		const crop = clampToImage(expand(box, margin), image);
		const shorter = Math.min(boxWidth(crop), boxHeight(crop));
		const longer = Math.max(boxWidth(crop), boxHeight(crop));
		const scale = Math.min(Math.max(1, DETECTOR_MIN_SIDE / shorter), DETECTOR_MAX_SIDE / longer);
		const width = Math.max(DETECTOR_STRIDE, roundTo(boxWidth(crop) * scale, DETECTOR_STRIDE));
		const height = Math.max(DETECTOR_STRIDE, roundTo(boxHeight(crop) * scale, DETECTOR_STRIDE));
		const pixels = readRegion(image, crop, width, height).data;
		const plane = width * height;
		const input = new Float32Array(3 * plane);
		for (let index = 0; index < plane; index++) {
			for (let channel = 0; channel < 3; channel++) {
				const value = (pixels[index * 4 + 2 - channel] ?? 0) / 255;
				input[channel * plane + index] =
					(value - (DETECTOR_MEAN[channel] ?? 0)) / (DETECTOR_STD[channel] ?? 1);
			}
		}
		const output = await this.detector.run({
			x: new ort.Tensor('float32', input, [1, 3, height, width])
		});
		const map = output.fetch_name_0?.data;
		if (!(map instanceof Float32Array)) throw new Error('PP-OCRv5 detector returned no map');
		const scaleX = boxWidth(crop) / width;
		const scaleY = boxHeight(crop) / height;
		const found = orderLines(findLines({ width, height, data: map }), {
			x1: (box.x1 - crop.x1) / scaleX,
			y1: (box.y1 - crop.y1) / scaleY,
			x2: (box.x2 - crop.x1) / scaleX,
			y2: (box.y2 - crop.y1) / scaleY
		}).map((line) =>
			clampToImage(
				{
					x1: crop.x1 + line.x1 * scaleX,
					y1: crop.y1 + line.y1 * scaleY,
					x2: crop.x1 + line.x2 * scaleX,
					y2: crop.y1 + line.y2 * scaleY
				},
				image
			)
		);
		return (found.length > 0 ? found : [box]).map(toLine);
	}

	private async recognize(image: PixelSource, lines: readonly Line[]): Promise<string[]> {
		const texts: string[] = Array.from(lines, () => '');
		const bySize = lines
			.map((line, index) => ({ line, index }))
			.sort((a, b) => a.line.width - b.line.width);
		for (let start = 0; start < bySize.length; start += LINE_BATCH) {
			const batch = bySize.slice(start, start + LINE_BATCH);
			const width = Math.max(MIN_LINE_WIDTH, ...batch.map(({ line }) => line.width));
			const plane = LINE_HEIGHT * width;
			const input = new Float32Array(batch.length * 3 * plane);
			batch.forEach(({ line }, item) => {
				const pixels = readLine(image, line);
				for (let y = 0; y < LINE_HEIGHT; y++) {
					for (let x = 0; x < line.width; x++) {
						const source = (y * line.width + x) * 4;
						for (let channel = 0; channel < 3; channel++) {
							input[(item * 3 + channel) * plane + y * width + x] =
								(pixels[source + 2 - channel] ?? 0) / 127.5 - 1;
						}
					}
				}
			});
			const output = await this.recognizer.run({
				x: new ort.Tensor('float32', input, [batch.length, 3, LINE_HEIGHT, width])
			});
			const scores = output.fetch_name_0?.data;
			if (!(scores instanceof Float32Array)) throw new Error('PP-OCRv5 returned no scores');
			const itemSize = scores.length / batch.length;
			batch.forEach(({ index }, item) => {
				texts[index] = decodeCtc(
					scores.subarray(item * itemSize, (item + 1) * itemSize),
					this.labels
				);
			});
		}
		return texts;
	}
}

function roundTo(value: number, step: number): number {
	return Math.round(value / step) * step;
}

function toLine(box: Box): Line {
	const vertical = isVertical(box);
	const [along, across] = vertical
		? [boxHeight(box), boxWidth(box)]
		: [boxWidth(box), boxHeight(box)];
	const width = Math.min(MAX_LINE_WIDTH, Math.max(1, Math.ceil((LINE_HEIGHT * along) / across)));
	return { box, vertical, width };
}

/** The line's pixels at the recognizer's height, a vertical line turned a quarter counterclockwise. */
function readLine(image: PixelSource, line: Line): Uint8ClampedArray {
	if (!line.vertical) return readRegion(image, line.box, line.width, LINE_HEIGHT).data;
	const canvas = new OffscreenCanvas(line.width, LINE_HEIGHT);
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('2D canvas is unavailable');
	context.imageSmoothingQuality = 'high';
	context.translate(0, LINE_HEIGHT);
	context.rotate(-Math.PI / 2);
	const { box } = line;
	context.drawImage(
		image,
		box.x1,
		box.y1,
		boxWidth(box),
		boxHeight(box),
		0,
		0,
		LINE_HEIGHT,
		line.width
	);
	return context.getImageData(0, 0, line.width, LINE_HEIGHT).data;
}
