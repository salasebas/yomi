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

export async function sha256Hex(data: BufferSource): Promise<string> {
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

/** A download that is running, with the bytes it holds so far. */
export interface ModelDownload {
	readonly modelId: string;
	readonly progress: DownloadProgress;
}

export type DownloadEvent =
	| { readonly kind: 'progress'; readonly modelId: string; readonly progress: DownloadProgress }
	| { readonly kind: 'stopped'; readonly modelId: string }
	| { readonly kind: 'done'; readonly modelId: string }
	| { readonly kind: 'failed'; readonly modelId: string; readonly message: string };

interface RunningDownload {
	readonly controller: AbortController;
	readonly finished: Promise<void>;
	progress: DownloadProgress;
}

const downloads = new Map<string, RunningDownload>();
const listeners = new Map<string, Set<ProgressListener>>();
const watchers = new Set<(event: DownloadEvent) => void>();

function emit(event: DownloadEvent): void {
	for (const watcher of watchers) watcher(event);
}

function reportProgress(modelId: string, progress: DownloadProgress): void {
	const running = downloads.get(modelId);
	if (running) running.progress = progress;
	for (const listener of listeners.get(modelId) ?? []) listener(progress);
	emit({ kind: 'progress', modelId, progress });
}

/** The downloads running now, so a page that opens mid-download can show where each one is. */
export function runningDownloads(): ModelDownload[] {
	return Array.from(downloads, ([modelId, { progress }]) => ({ modelId, progress }));
}

/** Calls `watcher` for the progress, end and failure of every download; returns the unsubscribe. */
export function watchDownloads(watcher: (event: DownloadEvent) => void): () => void {
	watchers.add(watcher);
	return () => watchers.delete(watcher);
}

/** Stops the shared transfer for this model. Verified files remain in the cache. */
export function stopDownload(modelId: string): void {
	downloads
		.get(modelId)
		?.controller.abort(new DOMException('Model download stopped.', 'AbortError'));
}

const FILES_AT_ONCE = 6;

async function runDownload(model: ModelDefinition, signal?: AbortSignal): Promise<void> {
	const total = modelSize(model);
	let loaded = await downloadedBytes(model);
	const report = () => reportProgress(model.id, { loaded, total });
	report();
	const downloadFile = async (file: PinnedFile) => {
		if (await isCached(file)) return;
		signal?.throwIfAborted();
		let fileLoaded = 0;
		try {
			const data = await fetchVerified(
				file,
				(bytes) => {
					fileLoaded += bytes;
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
			loaded -= fileLoaded;
			report();
			throw error;
		}
	};
	const waiting = [...model.files];
	const failures: unknown[] = [];
	const lane = async () => {
		for (let file = waiting.shift(); file && failures.length === 0; file = waiting.shift()) {
			await downloadFile(file).catch((error: unknown) => failures.push(error));
		}
	};
	await Promise.all(Array.from({ length: FILES_AT_ONCE }, lane));
	if (failures.length > 0) throw failures[0];
}

/**
 * Downloads every file of the model that is not cached yet, up to six at once, verifying each
 * one. After a file fails, no new file starts, and the download fails once the files in flight
 * are stored. Concurrent calls for the same model share one download.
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
		let running = downloads.get(model.id);
		if (!running) {
			const controller = new AbortController();
			const transfer = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
			const finished = runDownload(model, transfer)
				.finally(() => downloads.delete(model.id))
				.then(
					() => emit({ kind: 'done', modelId: model.id }),
					(error: unknown) => {
						if (controller.signal.aborted) {
							emit({ kind: 'stopped', modelId: model.id });
							throw controller.signal.reason;
						}
						const message = error instanceof Error ? error.message : String(error);
						emit({ kind: 'failed', modelId: model.id, message });
						throw error;
					}
				);
			running = { controller, finished, progress: { loaded: 0, total: modelSize(model) } };
			downloads.set(model.id, running);
		}
		await running.finished;
	} finally {
		if (onProgress) listeners.get(model.id)?.delete(onProgress);
	}
}

/** Models downloading at once, with their progress summed. */
export class JointDownload {
	private constructor(
		private readonly progressById: Map<string, DownloadProgress>,
		readonly finished: Promise<void>
	) {}

	/**
	 * Counts the files each model already stores, then starts downloading the models together, so
	 * the summed progress starts from what is on disk.
	 */
	static async start(models: readonly ModelDefinition[]): Promise<JointDownload> {
		const progressById = new Map(
			await Promise.all(
				models.map(async (model): Promise<[string, DownloadProgress]> => [
					model.id,
					{ loaded: await downloadedBytes(model), total: modelSize(model) }
				])
			)
		);
		const finished = Promise.all(
			models.map((model) =>
				downloadModel(model, { onProgress: (progress) => progressById.set(model.id, progress) })
			)
		).then(() => undefined);
		return new JointDownload(progressById, finished);
	}

	includes(modelId: string): boolean {
		return this.progressById.has(modelId);
	}

	/** The bytes of every model, stored or downloaded so far, against their total. */
	progress(): DownloadProgress {
		let loaded = 0;
		let total = 0;
		for (const progress of this.progressById.values()) {
			loaded += progress.loaded;
			total += progress.total;
		}
		return { loaded, total };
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

/** Deletes every entry that is not one of `files` from the caches that `files` are stored in. */
export async function deleteUnlistedFiles(
	files: readonly Pick<PinnedFile, 'url' | 'cache'>[]
): Promise<void> {
	const listed = new Set(files.map((file) => new Request(file.url).url));
	for (const name of new Set(files.map((file) => file.cache))) {
		const cache = await caches.open(name);
		for (const request of await cache.keys()) {
			if (!listed.has(request.url)) await cache.delete(request);
		}
	}
}
