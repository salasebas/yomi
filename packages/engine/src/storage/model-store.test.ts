import { afterEach, beforeEach, expect, test } from 'bun:test';
import {
	downloadModel,
	downloadModels,
	watchDownloads,
	type DownloadProgress,
	type ModelDefinition,
	type PinnedFile
} from './model-store';

const CHUNK = 4;

class MemoryCaches {
	readonly stored = new Map<string, ArrayBuffer>();

	async open() {
		const stored = this.stored;
		return {
			async match(url: string) {
				const data = stored.get(url);
				return data ? new Response(data.slice(0)) : undefined;
			},
			async put(url: string, response: Response) {
				stored.set(url, await response.arrayBuffer());
			},
			async delete(url: string) {
				return stored.delete(url);
			}
		};
	}
}

const bodies = new Map<string, Uint8Array>();
const fetched: string[] = [];
let caches: MemoryCaches;
const realFetch = globalThis.fetch;

async function pinned(url: string, size: number): Promise<PinnedFile> {
	const bytes = new Uint8Array(size).map((_, index) => index % 251);
	bodies.set(url, bytes);
	const digest = await crypto.subtle.digest('SHA-256', bytes);
	const sha256 = Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, '0')
	).join('');
	return { url, sha256, size, cache: 'test-models' };
}

async function model(id: string, sizes: readonly number[]): Promise<ModelDefinition> {
	const files = await Promise.all(
		sizes.map((size, index) => pinned(`https://models.example/${id}/${index}`, size))
	);
	return { id, name: id, license: 'test', source: 'https://models.example', files };
}

function servedInChunks(bytes: Uint8Array): Response {
	let offset = 0;
	const body = new ReadableStream<Uint8Array>({
		pull(controller) {
			if (offset >= bytes.byteLength) {
				controller.close();
				return;
			}
			controller.enqueue(bytes.slice(offset, offset + CHUNK));
			offset += CHUNK;
		}
	});
	return new Response(body);
}

beforeEach(() => {
	caches = new MemoryCaches();
	Object.assign(globalThis, { caches });
	globalThis.fetch = Object.assign(
		async (input: string | URL | Request) => {
			const url = String(input);
			fetched.push(url);
			const bytes = bodies.get(url);
			return bytes ? servedInChunks(bytes) : new Response(null, { status: 404 });
		},
		{ preconnect: realFetch.preconnect }
	);
});

afterEach(() => {
	globalThis.fetch = realFetch;
	fetched.length = 0;
	bodies.clear();
});

function rises(progress: readonly DownloadProgress[]): boolean {
	return progress.every((step, index) => index === 0 || step.loaded >= progress[index - 1]!.loaded);
}

test('reports the missing models as one download that only rises', async () => {
	const stored = await model('stored', [8]);
	const first = await model('first', [12, 8]);
	const second = await model('second', [16]);
	await downloadModels([stored], () => {});

	const progress: DownloadProgress[] = [];
	await downloadModels([stored, first, second], (step) => progress.push(step));

	expect(progress[0]).toEqual({ loaded: 0, total: 36 });
	expect(progress.at(-1)).toEqual({ loaded: 36, total: 36 });
	expect(rises(progress)).toBe(true);
});

test('reports nothing when every model is stored', async () => {
	const stored = await model('stored', [8, 4]);
	await downloadModels([stored], () => {});

	const progress: DownloadProgress[] = [];
	await downloadModels([stored], (step) => progress.push(step));

	expect(progress).toEqual([]);
});

test('two jobs that need the same models share one download and both see it finish', async () => {
	const shared = await model('shared', [12, 8]);

	const first: DownloadProgress[] = [];
	const second: DownloadProgress[] = [];
	await Promise.all([
		downloadModels([shared], (step) => first.push(step)),
		downloadModels([shared], (step) => second.push(step))
	]);

	expect(fetched.toSorted()).toEqual(shared.files.map((file) => file.url));
	expect(first.at(-1)).toEqual({ loaded: 20, total: 20 });
	expect(second.at(-1)).toEqual({ loaded: 20, total: 20 });
	expect(rises(first) && rises(second)).toBe(true);
});

test('loading a stored model reports no download', async () => {
	const stored = await model('stored', [8, 4]);
	await downloadModel(stored);

	const progress: DownloadProgress[] = [];
	const stopWatching = watchDownloads((event) => {
		if (event.kind === 'progress') progress.push(event.progress);
	});
	await downloadModel(stored, { onProgress: (step) => progress.push(step) });
	stopWatching();

	expect(progress).toEqual([]);
});
