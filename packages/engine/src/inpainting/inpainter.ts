import { boxHeight, boxWidth, clampToImage, expand, type Box } from '../geometry';
import type { ExecutionProvider } from '../gpu';
import type { RgbaImage } from '../image';
import { INPAINTER } from '../models';
import { createSession, ort } from '../onnx';
import { loadModel, type ProgressListener } from '../storage/model-store';
import type { Mask, Rgb } from './mask';
import type { Patch } from './remove';

/** AOT-GAN needs a height and a width that are multiples of 8. */
const SIZE_MULTIPLE = 8;
/** Its reflection padding of 16 on a feature map downsampled by 4 fails on a side under 68. */
const MIN_SIDE = 72;
/** Pixels of artwork around the mask that the model sees; its cost grows with the crop's area. */
const CONTEXT_MARGIN = 32;
/** The most pixels the model fills in one run; a larger crop is scaled down to it and the fill scaled back up. */
const MAX_AREA = 512 * 512;

/** AOT-GAN, run on a crop around each mask with enough context for the surrounding artwork. */
export class Inpainter {
	constructor(private readonly session: Pick<ort.InferenceSession, 'run'>) {}

	static async load(
		provider: ExecutionProvider,
		onProgress?: ProgressListener
	): Promise<Inpainter> {
		const [model] = await loadModel(INPAINTER, onProgress);
		if (!model) throw new Error('Inpainting model is missing');
		return new Inpainter(await createSession(model, provider));
	}

	async inpaint(page: RgbaImage, mask: Mask): Promise<Patch> {
		const context = clampToImage(expand(mask.box, CONTEXT_MARGIN), page);
		const width = boxWidth(context);
		const height = boxHeight(context);
		const scale = Math.min(1, Math.sqrt(MAX_AREA / (width * height)));
		const scaledWidth = Math.max(1, Math.floor(width * scale));
		const scaledHeight = Math.max(1, Math.floor(height * scale));
		const paddedWidth = Math.max(MIN_SIDE, Math.ceil(scaledWidth / SIZE_MULTIPLE) * SIZE_MULTIPLE);
		const paddedHeight = Math.max(
			MIN_SIDE,
			Math.ceil(scaledHeight / SIZE_MULTIPLE) * SIZE_MULTIPLE
		);
		const plane = paddedWidth * paddedHeight;
		const maskWidth = boxWidth(mask.box);
		const meanColor = (area: Box): Rgb | 'letter' => {
			let red = 0;
			let green = 0;
			let blue = 0;
			for (let y = area.y1; y < area.y2; y++) {
				for (let x = area.x1; x < area.x2; x++) {
					const mx = x + context.x1 - mask.box.x1;
					const my = y + context.y1 - mask.box.y1;
					if (mx >= 0 && mx < maskWidth && my >= 0 && mask.data[my * maskWidth + mx] === 1) {
						return 'letter';
					}
					const source = ((y + context.y1) * page.width + x + context.x1) * 4;
					red += page.data[source] ?? 0;
					green += page.data[source + 1] ?? 0;
					blue += page.data[source + 2] ?? 0;
				}
			}
			const count = boxWidth(area) * boxHeight(area);
			return [red / count, green / count, blue / count];
		};

		const rgb = new Float32Array(3 * plane);
		const hole = new Float32Array(plane);
		for (let y = 0; y < paddedHeight; y++) {
			const scaledY = Math.min(y, scaledHeight - 1);
			for (let x = 0; x < paddedWidth; x++) {
				const index = y * paddedWidth + x;
				const scaledX = Math.min(x, scaledWidth - 1);
				const color = meanColor({
					x1: Math.floor((scaledX * width) / scaledWidth),
					y1: Math.floor((scaledY * height) / scaledHeight),
					x2: Math.ceil(((scaledX + 1) * width) / scaledWidth),
					y2: Math.ceil(((scaledY + 1) * height) / scaledHeight)
				});
				if (color === 'letter') {
					hole[index] = 1;
					continue;
				}
				color.forEach((value, channel) => (rgb[channel * plane + index] = value / 127.5 - 1));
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
			const modelX = Math.max(0, ((x + 0.5) * scaledWidth) / width - 0.5);
			const modelY = Math.max(0, ((y + 0.5) * scaledHeight) / height - 0.5);
			const left = Math.floor(modelX);
			const top = Math.floor(modelY);
			const right = Math.min(left + 1, scaledWidth - 1);
			const bottom = Math.min(top + 1, scaledHeight - 1);
			const across = modelX - left;
			const down = modelY - top;
			const channel = (offset: number) => {
				const at = (px: number, py: number) => result[offset * plane + py * paddedWidth + px] ?? 0;
				const upper = at(left, top) * (1 - across) + at(right, top) * across;
				const lower = at(left, bottom) * (1 - across) + at(right, bottom) * across;
				return Math.round((upper * (1 - down) + lower * down + 1) * 127.5);
			};
			patch.data.set([channel(0), channel(1), channel(2), 255], index * 4);
		});
		return { box: mask.box, pixels: patch };
	}
}
