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
 * The address a volume's pages are translated as. The local model names a page's series after the
 * URL's host, so a host made from the volume's id gives each volume a series of its own: file names
 * such as `Chapter 12` do not tell one manga from another.
 */
export async function volumePageUrl(volumeId: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(volumeId));
	const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0'));
	return `file://v${hex.join('').slice(0, 32)}/`;
}

/** Whether `pageUrl` comes from `volumePageUrl`: a file the browser opens itself has no host. */
export function isVolumeUrl(pageUrl: string): boolean {
	const { protocol, host } = new URL(pageUrl);
	return protocol === 'file:' && host !== '';
}

export function volumeId(name: string, bytes: number, pages: number): string {
	return `${name}:${bytes}:${pages}`;
}
