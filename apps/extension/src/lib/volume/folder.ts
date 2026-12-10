import { comparePaths, imageType, VolumeError, volumeId, type Volume } from './volume';

/** Opens the images of a folder the user picked, in the order of their paths. */
export function openFolder(files: readonly File[]): Volume {
	const images = files
		.filter((file) => imageType(file.webkitRelativePath || file.name))
		.sort((a, b) => comparePaths(a.webkitRelativePath, b.webkitRelativePath));
	const first = images[0];
	if (!first) throw new VolumeError('This folder has no JPEG, PNG, WebP, AVIF, GIF or BMP images.');
	const name = first.webkitRelativePath.split('/')[0] || first.name;
	const bytes = images.reduce((sum, file) => sum + file.size, 0);
	return {
		id: volumeId(name, bytes, images.length),
		name,
		pages: images.map((file) => ({ name: file.name, load: () => Promise.resolve(file) })),
		close() {}
	};
}
