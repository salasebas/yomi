import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PDF_CMAP_DIR, PDF_WASM_DIR, PDF_WORKER } from './pdf-files';
import { VolumeError, volumeId, type Volume } from './volume';

/** A page renders this many pixels along its longer side, about the size of a scanned page. */
const PAGE_LONG_SIDE = 2048;

function extensionUrl(path: string): string {
	return new URL(`/${path}`, location.origin).href;
}

async function renderPage(pdf: PDFDocumentProxy, number: number): Promise<Blob> {
	const page = await pdf.getPage(number);
	try {
		const natural = page.getViewport({ scale: 1 });
		const viewport = page.getViewport({
			scale: PAGE_LONG_SIDE / Math.max(natural.width, natural.height)
		});
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(viewport.width);
		canvas.height = Math.round(viewport.height);
		await page.render({ canvas, viewport }).promise;
		return await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob(
				(blob) => (blob ? resolve(blob) : reject(new Error(`Page ${number} did not render.`))),
				'image/png'
			)
		);
	} finally {
		page.cleanup();
	}
}

/** Opens a PDF with PDF.js, loaded only now, and renders each page as it is needed. */
export async function openPdf(file: File, name: string): Promise<Volume> {
	const pdfjs = await import('pdfjs-dist');
	pdfjs.GlobalWorkerOptions.workerSrc = extensionUrl(PDF_WORKER);
	const task = pdfjs.getDocument({
		data: new Uint8Array(await file.arrayBuffer()),
		cMapUrl: extensionUrl(`${PDF_CMAP_DIR}/`),
		wasmUrl: extensionUrl(`${PDF_WASM_DIR}/`)
	});
	let pdf: PDFDocumentProxy;
	try {
		pdf = await task.promise;
	} catch (error) {
		void task.destroy();
		const reason =
			error instanceof pdfjs.PasswordException ? 'is protected by a password' : 'cannot be read';
		throw new VolumeError(`${file.name} ${reason}.`);
	}
	return {
		id: volumeId(name, file.size, pdf.numPages),
		name,
		pages: Array.from({ length: pdf.numPages }, (_, index) => ({
			name: `Page ${index + 1}`,
			load: () => renderPage(pdf, index + 1)
		})),
		close() {
			void task.destroy();
		}
	};
}
