import { openArchive } from './archive';
import { openPdf } from './pdf';
import { VolumeError, type Volume } from './volume';

function withoutExtension(name: string): string {
	const dot = name.lastIndexOf('.');
	return dot > 0 ? name.slice(0, dot) : name;
}

async function signature(file: File): Promise<string> {
	const bytes = new Uint8Array(await file.slice(0, 5).arrayBuffer());
	return String.fromCharCode(...bytes);
}

/** Opens a ZIP or CBZ archive or a PDF, recognized by its first bytes rather than its name. */
export async function openFile(file: File): Promise<Volume> {
	const head = await signature(file);
	const name = withoutExtension(file.name);
	if (head.startsWith('%PDF-')) return openPdf(file, name);
	if (head.startsWith('PK')) return openArchive(file, name);
	if (head.startsWith('Rar!')) {
		throw new VolumeError('Yomi cannot open RAR or CBR archives. Open a ZIP, CBZ or PDF file.');
	}
	throw new VolumeError(`${file.name} is not a ZIP, CBZ or PDF file.`);
}
