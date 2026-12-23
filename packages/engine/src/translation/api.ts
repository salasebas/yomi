import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { APICallError, Output, RetryError, streamText, type LanguageModel } from 'ai';
import {
	API_PROVIDER_NAMES,
	isLocalServer,
	OPENAI_COMPATIBLE_URLS,
	type ApiConnection,
	type ApiProvider
} from './api-connection';
import {
	answerBubble,
	answerPage,
	type AskModel,
	type BubbleRequest,
	type PageAnswer,
	type PageRequest,
	type PageTranslator
} from './page-prompt';

/**
 * A request the provider refused. `fixedInSettings` is true when the key, the model or the address
 * is wrong, rather than the provider being busy or down.
 */
export class ApiTranslatorError extends Error {
	constructor(
		message: string,
		readonly fixedInSettings: boolean
	) {
		super(message);
		this.name = 'ApiTranslatorError';
	}
}

/** Statuses that mean a wrong key, model or address: a bad request, no access, or no such model. */
const SETTINGS_STATUSES = new Set([400, 401, 403, 404]);

function languageModel(connection: ApiConnection): LanguageModel {
	const model = connection.model.trim();
	switch (connection.provider) {
		case 'gemini':
			return createGoogleGenerativeAI({ apiKey: connection.apiKey.trim() })(model);
		case 'openai':
		case 'openrouter':
			return createOpenAICompatible({
				name: connection.provider,
				baseURL: OPENAI_COMPATIBLE_URLS[connection.provider],
				apiKey: connection.apiKey.trim(),
				supportsStructuredOutputs: true
			})(model);
		case 'ollama':
		case 'lmstudio':
			return createOpenAICompatible({
				name: connection.provider,
				baseURL: connection.baseUrl.trim(),
				supportsStructuredOutputs: true
			})(model);
		default: {
			const _exhaustive: never = connection;
			return _exhaustive;
		}
	}
}

/**
 * A fetch that never reached the server. Chrome rejects it with a `TypeError` that has no `cause`,
 * which the AI SDK passes on unwrapped; a runtime that gives a cause gets an `APICallError` without
 * a status.
 */
function isUnreachable(error: unknown): boolean {
	return (
		(error instanceof TypeError && /^(failed to fetch|fetch failed)$/i.test(error.message)) ||
		(APICallError.isInstance(error) && error.statusCode === undefined)
	);
}

function translatorError(error: unknown, provider: ApiProvider): ApiTranslatorError {
	const failure = RetryError.isInstance(error) ? error.lastError : error;
	const name = API_PROVIDER_NAMES[provider];
	if (isUnreachable(failure)) {
		return isLocalServer(provider)
			? new ApiTranslatorError(
					`Could not reach ${name}. Check that it runs and that its address is right.`,
					true
				)
			: new ApiTranslatorError(`Could not reach ${name}. Check your connection.`, false);
	}
	if (
		failure instanceof DOMException &&
		(failure.name === 'TimeoutError' || failure.name === 'AbortError')
	) {
		return new ApiTranslatorError(`${name} did not finish in time. Try again.`, false);
	}
	if (!APICallError.isInstance(failure) || failure.statusCode === undefined) {
		return new ApiTranslatorError(`${name} could not complete the translation. Try again.`, false);
	}
	return new ApiTranslatorError(
		SETTINGS_STATUSES.has(failure.statusCode)
			? `${name} rejected the request (HTTP ${failure.statusCode}). Check your translation settings.`
			: `${name} answered HTTP ${failure.statusCode}. Try again later.`,
		SETTINGS_STATUSES.has(failure.statusCode)
	);
}

/**
 * Translates a whole page, or one of its texts, per request through the provider the user
 * configured, with their own key. Only the page's text and the series context leave the device; the
 * key goes in a header.
 */
export class ApiTranslator implements PageTranslator {
	private readonly model: LanguageModel;
	private readonly provider: ApiProvider;

	/** `connection` must be complete: `missingApiSetting` returns `undefined` for it. */
	constructor(
		connection: ApiConnection,
		private readonly signal?: AbortSignal
	) {
		this.model = languageModel(connection);
		this.provider = connection.provider;
	}

	translatePage(request: PageRequest): Promise<PageAnswer> {
		return this.explainFailure(answerPage(request, this.ask));
	}

	translateBubble(request: BubbleRequest): Promise<string> {
		return this.explainFailure(answerBubble(request, this.ask));
	}

	private explainFailure<T>(answer: Promise<T>): Promise<T> {
		return answer.catch((error: unknown) => {
			this.signal?.throwIfAborted();
			throw translatorError(error, this.provider);
		});
	}

	private readonly ask: AskModel = async ({ prompt, stream }) => {
		const result = streamText({
			model: this.model,
			abortSignal: this.signal,
			timeout: { totalMs: 300_000, chunkMs: 60_000 },
			instructions: prompt.system,
			prompt: prompt.user,
			output: Output.object({ schema: prompt.apiOutput }),
			// streamText logs every error to the console unless `onError` is set. The loop below
			// gets each error from the stream and throws it instead.
			onError: () => {}
		});
		let answer = '';
		let finishReason: string | undefined;
		for await (const part of result.stream) {
			if (part.type === 'text-delta') {
				answer += part.text;
				stream.write(part.text);
			} else if (part.type === 'finish') {
				finishReason = part.finishReason;
			} else if (part.type === 'abort') {
				throw new DOMException('Translation interrupted', 'AbortError');
			} else if (part.type === 'error') {
				throw part.error;
			}
		}
		return { answer, finishReason };
	};
}
