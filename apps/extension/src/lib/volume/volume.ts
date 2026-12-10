/** One page of a volume; `load` reads or renders its image. */
export interface VolumePage {
	readonly name: string;
	load(): Promise<Blob>;
}

/** A manga volume opened from the device: a folder of images, a ZIP or CBZ archive, or a PDF. */
export interface Volume {
	/** Stays the same when the user opens the same file or folder again. */
	readonly id: string;
	readonly name: string;
	readonly pages: readonly VolumePage[];
	/** Frees what reading the volume holds, such as a PDF's worker. */
	close(): void;
}

/** A reason a file or folder cannot open, worded for the reader. */
export class VolumeError extends Error {
	override readonly name = 'VolumeError';
}

const IMAGE_TYPES: Readonly<Record<string, string>> = {
	avif: 'image/avif',
	bmp: 'image/bmp',
	gif: 'image/gif',
	jpeg: 'image/jpeg',
	jpg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp'
};

/** The image type a file name's extension names, or `undefined` for anything that is not an image. */
export function imageType(path: string): string | undefined {
	const name = path.split('/').at(-1) ?? '';
	if (name.startsWith('.')) return undefined;
	const extension = name.split('.').at(-1)?.toLowerCase() ?? '';
	return IMAGE_TYPES[extension];
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Orders paths the way people number pages, so `2.jpg` comes before `10.jpg`. */
export function comparePaths(a: string, b: string): number {
	return collator.compare(a, b);
}

/**
 * The address a volume's pages are translated as. The local model takes a page's series from the
 * path up to its first segment with a digit, so each word of the name becomes a segment: the
 * volumes `One Piece v01` and `One Piece v02` share the series `One/Piece`.
 */
export function volumePageUrl(name: string): string {
	const words = name.split(/\s+/).filter(Boolean);
	return `file:///${words.map((word) => encodeURIComponent(word)).join('/')}`;
}

export function volumeId(name: string, bytes: number, pages: number): string {
	return `${name}:${bytes}:${pages}`;
}
