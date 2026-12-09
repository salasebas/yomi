import { beforeEach, expect, spyOn, test } from 'bun:test';
import { downloadModel, type DownloadProgress, type PinnedFile } from './model-store';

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
