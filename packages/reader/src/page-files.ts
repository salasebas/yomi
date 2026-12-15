import { zipSync } from 'fflate';

export interface PageFile {
	readonly name: string;
	readonly blob: Blob;
}

const FALLBACK_STEM = 'page';
const MAX_NAME_LENGTH = 100;

/** Drops the characters Windows, macOS and ZIP paths reserve, and the dots and spaces around. */
function safeName(name: string): string {
	return name
		.replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-')
		.slice(0, MAX_NAME_LENGTH)
		.replace(/^[\s.]+|[\s.]+$/g, '');
}

function decodedSegment(segment: string): string {
	try {
		return decodeURIComponent(segment);
	} catch {
		return segment;
	}
}

/** The image's file name without its extension, or `page` when its URL has none. */
export function fileStem(imageUrl: string): string {
	const url = new URL(imageUrl);
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return FALLBACK_STEM;
	const name = decodedSegment(url.pathname.split('/').at(-1) ?? '');
	return safeName(name.replace(/\.[^.]*$/, '')) || FALLBACK_STEM;
}

export function translatedFileName(imageUrl: string): string {
	return `${fileStem(imageUrl)}-translated.png`;
}

/** Numbered from 1 with a fixed width, so any file list sorts the pages in reading order. */
export function archiveEntryName(index: number, count: number, imageUrl: string): string {
	const number = String(index + 1).padStart(String(count).length, '0');
	return `${number}-${fileStem(imageUrl)}.png`;
}

export function archiveName(title: string, host: string): string {
	return `${safeName(title) || safeName(host) || FALLBACK_STEM}.zip`;
}

/** Stores the files without compressing them again: PNG is already compressed. */
export async function zipFiles(files: readonly PageFile[]): Promise<Blob> {
	const entries = await Promise.all(
		files.map(async ({ name, blob }) => [name, new Uint8Array(await blob.arrayBuffer())] as const)
	);
	return new Blob([zipSync(Object.fromEntries(entries), { level: 0 })], {
		type: 'application/zip'
	});
}

/** Revoking the URL right after the click can cancel the download, so it waits. */
const REVOKE_AFTER_MS = 60_000;

/** Saves `blob` to the user's downloads folder, as the browser saves any link with `download`. */
export function saveFile(blob: Blob, name: string): void {
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
