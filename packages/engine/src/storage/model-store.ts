/** A weight or data file pinned to a commit, verified against its SHA-256 before use. */
export interface PinnedFile {
	readonly url: string;
	readonly sha256: string;
	readonly size: number;
	/** Cache API storage that holds the file, keyed by `url`. */
	readonly cache: string;
}

export interface ModelDefinition {
	readonly id: string;
	readonly name: string;
	readonly license: string;
	readonly source: string;
	readonly files: readonly PinnedFile[];
}

export interface DownloadProgress {
	readonly loaded: number;
	readonly total: number;
}

export type ProgressListener = (progress: DownloadProgress) => void;

export class IntegrityError extends Error {
	constructor(url: string, reason: string) {
		super(`${url} failed verification: ${reason}`);
		this.name = 'IntegrityError';
	}
}

export function modelSize(model: ModelDefinition): number {
	return model.files.reduce((sum, file) => sum + file.size, 0);
}

async function sha256Hex(data: ArrayBuffer): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', data);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verify(file: PinnedFile, data: ArrayBuffer): Promise<void> {
	if (data.byteLength !== file.size) {
		throw new IntegrityError(file.url, `expected ${file.size} bytes, got ${data.byteLength}`);
	}
	const hash = await sha256Hex(data);
	if (hash !== file.sha256) {
		throw new IntegrityError(file.url, `expected SHA-256 ${file.sha256}, got ${hash}`);
	}
}

async function fetchVerified(
	file: PinnedFile,
	onBytes: (bytes: number) => void,
	signal?: AbortSignal
): Promise<ArrayBuffer> {
	const response = await fetch(file.url, { signal });
	if (!response.ok || !response.body) {
		throw new Error(`Download of ${file.url} failed with HTTP ${response.status}`);
	}
	const data = new Uint8Array(file.size);
	let offset = 0;
	const reader = response.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		if (offset + value.byteLength > file.size) {
			await reader.cancel();
			throw new IntegrityError(file.url, `more than ${file.size} bytes`);
		}
		data.set(value, offset);
		offset += value.byteLength;
		onBytes(value.byteLength);
	}
	const buffer = data.buffer.slice(0, offset);
	await verify(file, buffer);
	return buffer;
}

async function isCached(file: PinnedFile): Promise<boolean> {
	const cache = await caches.open(file.cache);
	return (await cache.match(file.url)) !== undefined;
}

export async function downloadedBytes(model: ModelDefinition): Promise<number> {
	let bytes = 0;
	for (const file of model.files) {
		if (await isCached(file)) bytes += file.size;
	}
	return bytes;
}

const downloads = new Map<string, Promise<void>>();
const listeners = new Map<string, Set<ProgressListener>>();

async function runDownload(model: ModelDefinition, signal?: AbortSignal): Promise<void> {
	const total = modelSize(model);
	let loaded = await downloadedBytes(model);
	const report = () => {
		for (const listener of listeners.get(model.id) ?? []) listener({ loaded, total });
	};
	report();
	for (const file of model.files) {
		if (await isCached(file)) continue;
		const fileStart = loaded;
		try {
			const data = await fetchVerified(
				file,
				(bytes) => {
					loaded += bytes;
					report();
				},
				signal
			);
			const cache = await caches.open(file.cache);
			await cache.put(
				file.url,
				new Response(data, {
					headers: { 'content-length': String(file.size) }
				})
			);
		} catch (error) {
			loaded = fileStart;
			report();
			throw error;
		}
	}
}

/**
 * Downloads every file of the model that is not cached yet, verifying each one.
 * Concurrent calls for the same model share one download.
 */
export async function downloadModel(
	model: ModelDefinition,
	options: { onProgress?: ProgressListener; signal?: AbortSignal } = {}
): Promise<void> {
	const { onProgress, signal } = options;
	if (onProgress) {
		const set = listeners.get(model.id) ?? new Set();
		set.add(onProgress);
		listeners.set(model.id, set);
	}
	try {
		let download = downloads.get(model.id);
		if (!download) {
			download = runDownload(model, signal).finally(() => downloads.delete(model.id));
			downloads.set(model.id, download);
		}
		await download;
	} finally {
		if (onProgress) listeners.get(model.id)?.delete(onProgress);
	}
}

/**
 * Reads a cached file after checking its SHA-256. A corrupt file is deleted, so the next
 * `downloadModel` fetches it again.
 */
export async function readModelFile(file: PinnedFile): Promise<ArrayBuffer> {
	const cache = await caches.open(file.cache);
	const response = await cache.match(file.url);
	if (!response) throw new Error(`${file.url} is not downloaded`);
	const data = await response.arrayBuffer();
	try {
		await verify(file, data);
	} catch (error) {
		await cache.delete(file.url);
		throw error;
	}
	return data;
}

/** Downloads the model when needed, then returns every file verified, in `model.files` order. */
export async function loadModel(
	model: ModelDefinition,
	onProgress?: ProgressListener
): Promise<ArrayBuffer[]> {
	await downloadModel(model, { onProgress });
	try {
		return await Promise.all(model.files.map(readModelFile));
	} catch (error) {
		if (!(error instanceof IntegrityError)) throw error;
		await downloadModel(model, { onProgress });
		return Promise.all(model.files.map(readModelFile));
	}
}

export async function deleteModel(model: ModelDefinition): Promise<void> {
	for (const file of model.files) {
		const cache = await caches.open(file.cache);
		await cache.delete(file.url);
	}
}
