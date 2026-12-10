/** A compiled WebLLM model library; apps bundle it instead of fetching code at runtime. */
export interface ModelLibrary {
	readonly file: string;
	readonly url: string;
	readonly sha256: string;
	readonly size: number;
}

export const QWEN3_4B_LIBRARY: ModelLibrary = {
	file: 'Qwen3-4B-q4f16_1_cs1k-webgpu.wasm',
	url: 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/146ed9cd4b4062e967b017fd2291f7106b50599f/web-llm-models/v0_2_87/base/Qwen3-4B-q4f16_1_cs1k-webgpu.wasm',
	sha256: '2afc399ed01d8ae641beac0528567c8ce22e8c9c7203ba0827c44e13c62be99c',
	size: 6_874_869
};

export const MODEL_LIBRARIES: readonly ModelLibrary[] = [QWEN3_4B_LIBRARY];

/**
 * Where an app serves `library`, relative to its root. The path holds the library's SHA-256, so
 * a library with other bytes gets another URL and no cache keyed by URL returns the old one.
 */
export function modelLibraryPath(library: ModelLibrary): string {
	return `webllm/${library.sha256}/${library.file}`;
}

/** The Cache API storage where WebLLM keeps each model library it fetches over HTTP, keyed by URL. */
export const MODEL_LIBRARY_CACHE = 'webllm/wasm';
