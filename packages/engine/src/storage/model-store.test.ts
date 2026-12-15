import { beforeEach, expect, spyOn, test } from 'bun:test';
import {
	downloadModel,
	JointDownload,
	stopDownload,
	watchDownloads,
	type DownloadProgress,
	type PinnedFile
} from './model-store';

const stored = new Map<string, Response>();

beforeEach(() => {
	stored.clear();
	// Bun has no Cache API; downloads only need open, match and put.
	Object.defineProperty(globalThis, 'caches', {
		configurable: true,
		value: {
			open: async () => ({
				match: async (url: string) => stored.get(url)?.clone(),
				put: async (url: string, response: Response) => void stored.set(url, response)
			})
		}
	});
});

async function pinned(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<PinnedFile> {
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	return {
		url: `https://models.test/${name}`,
		sha256: Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(''),
		size: bytes.byteLength,
		cache: 'test'
	};
}

test('a model whose file fails verification fails after its other files are stored, and the next download fetches only that file', async () => {
	const encoderBytes = new Uint8Array([1, 2, 3]);
	const decoderBytes = new Uint8Array([4, 5, 6, 7]);
	const encoder = await pinned('encoder', encoderBytes);
	const decoder = await pinned('decoder', decoderBytes);
	const bodies = new Map([
		[encoder.url, encoderBytes],
		[decoder.url, decoderBytes]
	]);
	const model = { id: 'ocr', name: 'OCR', license: 'MIT', source: '', files: [decoder, encoder] };

	let corrupt = decoder.url;
	const fetched: string[] = [];
	const huggingFace = Object.assign(
		async (input: RequestInfo | URL) => {
			const url = String(input);
			fetched.push(url);
			if (url === corrupt) return new Response(new Uint8Array([9, 9, 9, 9]));
			if (url === encoder.url) await Bun.sleep(20);
			return new Response(bodies.get(url));
		},
		{ preconnect: fetch.preconnect }
	);
	spyOn(globalThis, 'fetch').mockImplementation(huggingFace);

	const progress: DownloadProgress[] = [];
	await expect(
		downloadModel(model, { onProgress: (event) => progress.push(event) })
	).rejects.toThrow('failed verification');
	expect([...stored.keys()]).toEqual([encoder.url]);
	expect(progress.at(-1)).toEqual({ loaded: encoder.size, total: encoder.size + decoder.size });

	corrupt = '';
	fetched.length = 0;
	await downloadModel(model);
	expect(fetched).toEqual([decoder.url]);
	expect(stored.size).toBe(2);
});

test('stopping a shared transfer aborts the fetch and resumes from verified files', async () => {
	const first = await pinned('first', new Uint8Array([1]));
	const next = await pinned('next', new Uint8Array([2]));
	const model = { id: 'local', name: 'Local', license: 'MIT', source: '', files: [first, next] };
	stored.set(first.url, new Response(new Uint8Array([1])));
	const fetched: string[] = [];
	const started = Promise.withResolvers<void>();
	const server = Object.assign(
		async (input: RequestInfo | URL, options?: RequestInit) => {
			fetched.push(String(input));
			if (fetched.length > 1) return new Response(new Uint8Array([2]));
			return new Promise<Response>((_, reject) => {
				const signal = options?.signal;
				signal?.addEventListener('abort', () => reject(signal.reason));
				started.resolve();
			});
		},
		{ preconnect: fetch.preconnect }
	);
	const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(server);
	const events: string[] = [];
	const unwatch = watchDownloads((event) => {
		if (event.kind !== 'progress') events.push(event.kind);
	});
	try {
		const transfer = Promise.allSettled([downloadModel(model), downloadModel(model)]);
		await started.promise;
		stopDownload(model.id);
		expect(await transfer).toMatchObject([
			{ status: 'rejected', reason: { name: 'AbortError' } },
			{ status: 'rejected', reason: { name: 'AbortError' } }
		]);
		expect(events).toEqual(['stopped']);
		expect([...stored.keys()]).toEqual([first.url]);
		await downloadModel(model);
		expect(fetched).toEqual([next.url, next.url]);
		expect(events).toEqual(['stopped', 'done']);
	} finally {
		unwatch();
		fetchSpy.mockRestore();
	}
});

test('a model fetches at most six files at once', async () => {
	const files = await Promise.all(
		Array.from({ length: 8 }, (_, index) => pinned(`shard-${index}`, new Uint8Array([index])))
	);
	const model = { id: 'llm', name: 'LLM', license: 'MIT', source: '', files };
	let open = 0;
	let mostOpen = 0;
	const huggingFace = Object.assign(
		async (input: RequestInfo | URL) => {
			open++;
			mostOpen = Math.max(mostOpen, open);
			await Bun.sleep(5);
			open--;
			const index = files.findIndex((file) => file.url === String(input));
			return new Response(new Uint8Array([index]));
		},
		{ preconnect: fetch.preconnect }
	);
	spyOn(globalThis, 'fetch').mockImplementation(huggingFace);

	await downloadModel(model);
	expect(mostOpen).toBe(6);
	expect(stored.size).toBe(8);
});

test('a model starts no new file after one fails', async () => {
	const files = await Promise.all(
		Array.from({ length: 8 }, (_, index) => pinned(`shard-${index}`, new Uint8Array([index])))
	);
	const model = { id: 'llm', name: 'LLM', license: 'MIT', source: '', files };
	const fetched: string[] = [];
	const huggingFace = Object.assign(
		async (input: RequestInfo | URL) => {
			const url = String(input);
			fetched.push(url);
			if (url === files[0]?.url) return new Response(new Uint8Array([9]));
			await Bun.sleep(5);
			return new Response(new Uint8Array([files.findIndex((file) => file.url === url)]));
		},
		{ preconnect: fetch.preconnect }
	);
	spyOn(globalThis, 'fetch').mockImplementation(huggingFace);

	await expect(downloadModel(model)).rejects.toThrow('failed verification');
	expect(fetched).toHaveLength(6);
	expect(stored.size).toBe(5);
});

test('a joint download of models already stored starts at their full size', async () => {
	const detector = await pinned('detector', new Uint8Array([1, 2]));
	const encoder = await pinned('encoder', new Uint8Array([3, 4, 5]));
	const decoder = await pinned('decoder', new Uint8Array([6]));
	for (const [file, bytes] of [
		[detector, [1, 2]],
		[encoder, [3, 4, 5]],
		[decoder, [6]]
	] as const) {
		stored.set(file.url, new Response(new Uint8Array(bytes)));
	}
	spyOn(globalThis, 'fetch').mockRejectedValue(new Error('stored models need no fetch'));
	const models = [
		{ id: 'detector', name: 'Detector', license: 'MIT', source: '', files: [detector] },
		{ id: 'ocr', name: 'OCR', license: 'MIT', source: '', files: [encoder, decoder] }
	];

	const download = await JointDownload.start(models);
	expect(download.progress()).toEqual({ loaded: 6, total: 6 });
	await download.finished;
});

test('a joint download never drops its sum when one model finishes first', async () => {
	const detector = await pinned('detector', new Uint8Array([1, 2]));
	const shards = await Promise.all(
		Array.from({ length: 3 }, (_, index) => pinned(`ocr-${index}`, new Uint8Array([index, index])))
	);
	const huggingFace = Object.assign(
		async (input: RequestInfo | URL) => {
			const url = String(input);
			if (url === detector.url) return new Response(new Uint8Array([1, 2]));
			const index = shards.findIndex((file) => file.url === url);
			await Bun.sleep(10 * (index + 1));
			return new Response(new Uint8Array([index, index]));
		},
		{ preconnect: fetch.preconnect }
	);
	spyOn(globalThis, 'fetch').mockImplementation(huggingFace);
	const models = [
		{ id: 'detector', name: 'Detector', license: 'MIT', source: '', files: [detector] },
		{ id: 'ocr', name: 'OCR', license: 'MIT', source: '', files: shards }
	];

	const download = await JointDownload.start(models);
	const sums: number[] = [];
	const record = () => sums.push(download.progress().loaded);
	await Promise.all(models.map((model) => downloadModel(model, { onProgress: record })));
	await download.finished;
	expect(sums).toEqual(sums.toSorted((a, b) => a - b));
	expect(sums.at(-1)).toBe(8);
	expect(download.progress()).toEqual({ loaded: 8, total: 8 });
});
