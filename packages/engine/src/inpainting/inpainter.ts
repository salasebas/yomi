import { boxHeight, boxWidth, clampToImage, expand } from '../geometry';
import type { ExecutionProvider } from '../gpu';
import { readPixels, type PixelSource } from '../image';
import { INPAINTER } from '../models';
import { createSession, ort } from '../onnx';
import { loadModel, type ProgressListener } from '../storage/model-store';
import type { Mask } from './mask';
import type { Patch } from './remove';

/** AOT-GAN needs a height and a width that are multiples of 8. */
const SIZE_MULTIPLE = 8;
/** Pixels of artwork around the mask that the model sees; its cost grows with the crop's area. */
const CONTEXT_MARGIN = 32;

/** AOT-GAN, run on a crop around each mask with enough context for the surrounding artwork. */
export class Inpainter {
	private constructor(private readonly session: ort.InferenceSession) {}

	static async load(
		provider: ExecutionProvider,
		onProgress?: ProgressListener
	): Promise<Inpainter> {
		const [model] = await loadModel(INPAINTER, onProgress);
		if (!model) throw new Error('Inpainting model is missing');
		return new Inpainter(await createSession(model, provider));
	}

	async inpaint(image: PixelSource, mask: Mask): Promise<Patch> {
		const context = clampToImage(expand(mask.box, CONTEXT_MARGIN), image);
		const width = boxWidth(context);
		const height = boxHeight(context);
		const paddedWidth = Math.ceil(width / SIZE_MULTIPLE) * SIZE_MULTIPLE;
		const paddedHeight = Math.ceil(height / SIZE_MULTIPLE) * SIZE_MULTIPLE;
		const plane = paddedWidth * paddedHeight;
		const pixels = readPixels(image, context).data;
		const maskWidth = boxWidth(mask.box);

		const rgb = new Float32Array(3 * plane);
		const hole = new Float32Array(plane);
		for (let y = 0; y < paddedHeight; y++) {
			for (let x = 0; x < paddedWidth; x++) {
				const index = y * paddedWidth + x;
				const mx = x + context.x1 - mask.box.x1;
				const my = y + context.y1 - mask.box.y1;
				const isHole =
					x < width &&
					y < height &&
					mx >= 0 &&
					mx < maskWidth &&
					mask.data[my * maskWidth + mx] === 1;
				if (isHole) {
					hole[index] = 1;
					continue;
				}
				const source = (Math.min(y, height - 1) * width + Math.min(x, width - 1)) * 4;
				for (let channel = 0; channel < 3; channel++) {
					rgb[channel * plane + index] = (pixels[source + channel] ?? 0) / 127.5 - 1;
				}
			}
		}
		const output = await this.session.run({
			image: new ort.Tensor('float32', rgb, [1, 3, paddedHeight, paddedWidth]),
			mask: new ort.Tensor('float32', hole, [1, 1, paddedHeight, paddedWidth])
		});
		const result = output.inpainted?.data;
		if (!(result instanceof Float32Array)) throw new Error('Inpainting model returned no image');

		const patch = new ImageData(maskWidth, boxHeight(mask.box));
		mask.data.forEach((isText, index) => {
			if (!isText) return;
			const x = (index % maskWidth) + mask.box.x1 - context.x1;
			const y = Math.floor(index / maskWidth) + mask.box.y1 - context.y1;
			const source = y * paddedWidth + x;
			const channel = (offset: number) =>
				Math.round(((result[offset * plane + source] ?? 0) + 1) * 127.5);
			patch.data.set([channel(0), channel(1), channel(2), 255], index * 4);
		});
		return { box: mask.box, pixels: patch };
	}
}
