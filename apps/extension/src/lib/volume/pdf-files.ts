/** Where the extension serves PDF.js's worker, relative to its root. */
export const PDF_WORKER = 'pdfjs/pdf.worker.min.mjs';
/** Where the extension serves PDF.js's image decoders, relative to its root. */
export const PDF_WASM_DIR = 'pdfjs/wasm';
/** The decoders PDF.js loads from `PDF_WASM_DIR`: JPEG 2000, JBIG2 and color profiles. */
export const PDF_WASM_FILES = ['openjpeg.wasm', 'jbig2.wasm', 'qcms_bg.wasm'] as const;
/** Where the extension serves the character maps PDF.js needs for Japanese text whose font is not embedded or names a standard map. */
export const PDF_CMAP_DIR = 'pdfjs/cmaps';
/** The license notices of those decoders, which their binaries must ship with. */
export const PDF_WASM_LICENSES = [
	'LICENSE_OPENJPEG',
	'LICENSE_PDFJS_OPENJPEG',
	'LICENSE_JBIG2',
	'LICENSE_PDFJS_JBIG2',
	'LICENSE_QCMS',
	'LICENSE_PDFJS_QCMS'
] as const;
