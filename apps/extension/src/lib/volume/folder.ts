import { comparePaths, imageType, VolumeError, volumeId, type Volume } from './volume';

/** An image of a folder and its path from there; storing a `File` can lose its `webkitRelativePath`. */
export interface FolderImage {
	readonly path: string;
	readonly file: File;
}

/** The images among the files of a folder the user picked. */
export function folderImages(files: Iterable<File>): FolderImage[] {
	return [...files]
		.map((file) => ({ path: file.webkitRelativePath || file.name, file }))
		.filter(({ path }) => imageType(path));
}

/** Opens the images of a folder, in the order of their paths. */
export function openFolder(folder: readonly FolderImage[]): Volume {
	const images = [...folder].sort((a, b) => comparePaths(a.path, b.path));
	const first = images[0];
	if (!first) throw new VolumeError('This folder has no JPEG, PNG, WebP, AVIF, GIF or BMP images.');
	const name = first.path.split('/')[0] || first.path;
	const bytes = images.reduce((sum, { file }) => sum + file.size, 0);
	return {
		id: volumeId(name, bytes, images.length),
		name,
		pages: images.map(({ file }) => ({ name: file.name, load: () => Promise.resolve(file) })),
		close() {}
	};
}
