import { unzip } from 'unzipit';
import { comparePaths, imageType, VolumeError, volumeId, type Volume } from './volume';

/** Reads a ZIP or CBZ archive in place: only its directory at first, then each page as it is needed. */
export async function openArchive(file: File, name: string): Promise<Volume> {
	let entries;
	try {
		({ entries } = await unzip(file));
	} catch (error) {
		throw new VolumeError(`${file.name} is not a readable ZIP archive: ${String(error)}`);
	}
	const pages = Object.values(entries)
		.filter((entry) => !entry.isDirectory && !entry.name.startsWith('__MACOSX/'))
		.flatMap((entry) => {
			const type = imageType(entry.name);
			return type ? [{ entry, type }] : [];
		})
		.sort((a, b) => comparePaths(a.entry.name, b.entry.name));
	if (pages.length === 0) {
		throw new VolumeError(`${file.name} has no JPEG, PNG, WebP, AVIF, GIF or BMP images.`);
	}
	if (pages.some(({ entry }) => entry.encrypted)) {
		throw new VolumeError(`${file.name} is encrypted. Open an archive without a password.`);
	}
	return {
		id: volumeId(name, file.size, pages.length),
		name,
		pages: pages.map(({ entry, type }) => ({
			name: entry.name.split('/').at(-1) ?? entry.name,
			load: () => entry.blob(type)
		})),
		close() {}
	};
}
