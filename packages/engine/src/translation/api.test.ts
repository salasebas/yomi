import { afterEach, describe, expect, test } from 'bun:test';
import { ApiTranslator, ApiTranslatorError } from './api';
import type { ApiConnection } from './api-connection';
import type { SeriesContext } from './series';

const TEXTS = ['こんにちは', 'またね'];
const ANSWER = '{"translations":{"1":"Hello","2":"See you"}}';
const KEY = 'secret-key-123';

/** A context whose summary is fresh, so the request asks for translations only. */
const CONTEXT: SeriesContext = {
	series: 'example.com/manga',
	chapter: 'example.com/manga/1',
	summary: 'Two friends meet.',
	glossary: [],
	recentPages: [],
	pagesSinceRefresh: 0
};

interface SentRequest {
	readonly url: string;
	readonly headers: Headers;
	readonly body: string;
}

function sse(events: readonly string[]): Response {
	return new Response(events.map((event) => `data: ${event}\n\n`).join(''), {
		headers: { 'content-type': 'text/event-stream' }
	});
}

/** A chat completions stream in OpenAI's format, in two pieces. */
function openAiStream(answer: string): Response {
	const chunk = (delta: object, finish: string | null) =>
		JSON.stringify({
			id: 'chatcmpl-1',
			object: 'chat.completion.chunk',
			created: 1,
			model: 'test-model',
			choices: [{ index: 0, delta, finish_reason: finish }]
		});
	const middle = Math.floor(answer.length / 2);
	return sse([
		chunk({ role: 'assistant', content: answer.slice(0, middle) }, null),
		chunk({ content: answer.slice(middle) }, null),
		chunk({}, 'stop'),
		'[DONE]'
	]);
}

/** A `streamGenerateContent` stream in Gemini's format. */
function geminiStream(answer: string): Response {
	return sse([
		JSON.stringify({
			candidates: [{ content: { role: 'model', parts: [{ text: answer }] }, index: 0 }]
		}),
		JSON.stringify({
			candidates: [
				{ content: { role: 'model', parts: [{ text: '' }] }, finishReason: 'STOP', index: 0 }
			],
			usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 }
		})
	]);
}

const realFetch = globalThis.fetch;

/** Answers each request with the next response, and records what was sent. */
function fakeProvider(responses: readonly Response[]): SentRequest[] {
	const sent: SentRequest[] = [];
	const fake = async (input: RequestInfo | URL, init?: RequestInit) => {
		const request = new Request(input, init);
		sent.push({ url: request.url, headers: request.headers, body: await request.text() });
		const response = responses[sent.length - 1];
		if (!response) throw new Error(`Unexpected request ${sent.length}`);
		return response;
	};
	globalThis.fetch = Object.assign(fake, { preconnect: realFetch.preconnect });
	return sent;
}

afterEach(() => {
	globalThis.fetch = realFetch;
});

async function translate(connection: ApiConnection, signal?: AbortSignal) {
	const streamed: [number, string][] = [];
	const answer = await new ApiTranslator(connection, signal).translatePage({
		texts: TEXTS,
		target: 'en',
		context: CONTEXT,
		onTranslation: (index, translation) => streamed.push([index, translation])
	});
	return { answer, streamed };
}

/** Every string the request body holds, wherever it sits. */
function bodyStrings(body: string): string[] {
	const strings: string[] = [];
	JSON.parse(body, (_key, value: unknown) => {
		if (typeof value === 'string') strings.push(value);
		return value;
	});
	return strings;
}

describe('ApiTranslator', () => {
	test('sends the page text to OpenAI with the key in a header and streams each translation', async () => {
		const sent = fakeProvider([openAiStream(ANSWER)]);

		const { answer, streamed } = await translate({
			provider: 'openai',
			model: 'test-model',
			apiKey: KEY
		});

		expect(answer.translations).toEqual(['Hello', 'See you']);
		expect(streamed).toEqual([
			[0, 'Hello'],
			[1, 'See you']
		]);
		const [request] = sent;
		expect(request?.url).toBe('https://api.openai.com/v1/chat/completions');
		expect(request?.url).not.toContain(KEY);
		expect(request?.headers.get('authorization')).toBe(`Bearer ${KEY}`);
		const body = JSON.parse(request?.body ?? '{}');
		expect(body.messages.map((message: { content: unknown }) => typeof message.content)).toEqual([
			'string',
			'string'
		]);
		expect(bodyStrings(request?.body ?? '{}').join('\n')).not.toContain(KEY);
		expect(body.messages[1].content).toContain('1. こんにちは\n2. またね');
	});

	test('sends the Gemini key in a header, never in the URL', async () => {
		const sent = fakeProvider([geminiStream(ANSWER)]);

		const { answer } = await translate({ provider: 'gemini', model: 'test-model', apiKey: KEY });

		expect(answer.translations).toEqual(['Hello', 'See you']);
		const [request] = sent;
		expect(request?.url).toStartWith(
			'https://generativelanguage.googleapis.com/v1beta/models/test-model:streamGenerateContent'
		);
		expect(request?.url).not.toContain(KEY);
		expect(request?.headers.get('x-goog-api-key')).toBe(KEY);
	});

	test('sends a local server its own address, without an authorization header', async () => {
		const sent = fakeProvider([openAiStream(ANSWER)]);

		await translate({ provider: 'ollama', model: 'qwen3:8b', baseUrl: 'http://127.0.0.1:9999/v1' });

		expect(sent[0]?.url).toBe('http://127.0.0.1:9999/v1/chat/completions');
		expect(sent[0]?.headers.has('authorization')).toBe(false);
	});

	test('asks again when the answer leaves a text out', async () => {
		const sent = fakeProvider([
			openAiStream('{"translations":{"1":"Hello","2":""}}'),
			openAiStream(ANSWER)
		]);

		const { answer } = await translate({ provider: 'openai', model: 'test-model', apiKey: KEY });

		expect(sent).toHaveLength(2);
		expect(answer.translations).toEqual(['Hello', 'See you']);
	});

	test('cancelling a pending translation aborts the provider request', async () => {
		const started = Promise.withResolvers<void>();
		globalThis.fetch = Object.assign(
			async (input: RequestInfo | URL, init?: RequestInit) => {
				const { signal } = new Request(input, init);
				started.resolve();
				return new Promise<Response>((_, reject) => {
					signal.addEventListener('abort', () => reject(signal.reason), { once: true });
				});
			},
			{ preconnect: realFetch.preconnect }
		);
		const controller = new AbortController();
		const request = translate(
			{ provider: 'gemini', model: 'test-model', apiKey: KEY },
			controller.signal
		);
		await started.promise;
		controller.abort();
		await expect(request).rejects.toMatchObject({ name: 'AbortError' });
	});

	test('reports a local server that does not answer as a problem the settings fix', async () => {
		globalThis.fetch = Object.assign(
			async () => {
				throw new TypeError('Failed to fetch');
			},
			{ preconnect: realFetch.preconnect }
		);

		const error = await translate({
			provider: 'ollama',
			model: 'qwen3:8b',
			baseUrl: 'http://localhost:11434/v1'
		}).catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(ApiTranslatorError);
		expect(error).toMatchObject({ fixedInSettings: true });
		expect(String(error)).toContain('Could not reach Ollama');
	});

	test('reports a provider that stays rate-limited after its retries as no settings problem', async () => {
		const rateLimited = () =>
			new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), {
				status: 429,
				headers: { 'content-type': 'application/json', 'retry-after-ms': '0' }
			});
		const sent = fakeProvider([rateLimited(), rateLimited(), rateLimited()]);

		const error = await translate({ provider: 'gemini', model: 'test-model', apiKey: KEY }).catch(
			(caught: unknown) => caught
		);

		expect(sent).toHaveLength(3);
		expect(error).toBeInstanceOf(ApiTranslatorError);
		expect(error).toMatchObject({ fixedInSettings: false });
		expect(String(error)).toContain('HTTP 429');
	});

	test('reports a rejected key as a problem the settings fix', async () => {
		fakeProvider([
			new Response(JSON.stringify({ error: { message: `Incorrect API key provided: ${KEY}` } }), {
				status: 401,
				headers: { 'content-type': 'application/json' }
			})
		]);

		const error = await translate({ provider: 'openai', model: 'test-model', apiKey: KEY }).catch(
			(caught: unknown) => caught
		);

		expect(error).toBeInstanceOf(ApiTranslatorError);
		expect(error).toMatchObject({ fixedInSettings: true });
		expect(String(error)).toContain('HTTP 401');
		expect(String(error)).not.toContain(KEY);
	});
});

test('extra local instructions on a page request never reach the API provider', async () => {
	const sent = fakeProvider([openAiStream(ANSWER)]);
	const request = {
		texts: TEXTS,
		target: 'en' as const,
		context: CONTEXT,
		onTranslation: () => {},
		notes: { text: 'Private guidance', tone: 'formal', honorifics: 'keep' },
		terms: [{ source: 'こんにちは', target: 'Private greeting', site: '', note: '' }]
	};
	await new ApiTranslator({ provider: 'openai', model: 'test-model', apiKey: KEY }).translatePage(
		request
	);
	expect(sent).toHaveLength(1);
	expect(sent[0]?.body).not.toContain('Private');
});
