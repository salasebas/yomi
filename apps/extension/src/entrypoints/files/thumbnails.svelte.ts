import type { Volume } from '@/lib/volume/volume';

const WIDTH = 160;

/** Small pictures of a volume's pages, made one at a time as the page picker shows them. */
export class Thumbnails {
	/** The address of each picture made so far, by page. */
	readonly urls = $state<Record<number, string>>({});
	private readonly wanted = new Set<number>();
	private readonly made = new Set<number>();
	private working = false;
	private closed = false;

	constructor(private readonly volume: Volume) {}

	/** Makes the page's picture in its turn, unless the returned function drops it before. */
	want(index: number): () => void {
		if (!this.made.has(index)) this.wanted.add(index);
		void this.work();
		return () => this.wanted.delete(index);
	}

	close(): void {
		this.closed = true;
		this.wanted.clear();
		for (const url of Object.values(this.urls)) URL.revokeObjectURL(url);
	}

	private async work(): Promise<void> {
		if (this.working) return;
		this.working = true;
		for (const index of this.wanted) {
			this.wanted.delete(index);
			this.made.add(index);
			try {
				const picture = await this.make(index);
				if (!this.closed) this.urls[index] = URL.createObjectURL(picture);
			} catch (error) {
				console.warn('Yomi could not draw a page thumbnail', { page: index + 1, error });
			}
		}
		this.working = false;
	}

	private async make(index: number): Promise<Blob> {
		const page = this.volume.pages[index];
		if (!page) throw new Error(`There is no page ${index + 1}.`);
		const bitmap = await createImageBitmap(await page.load(), {
			resizeWidth: WIDTH,
			resizeQuality: 'medium'
		});
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
		bitmap.close();
		return canvas.convertToBlob({ type: 'image/webp', quality: 0.8 });
	}
}
