import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { APICallError, Output, streamText, type LanguageModel } from 'ai';
import {
	API_PROVIDER_NAMES,
	isLocalServer,
	OPENAI_COMPATIBLE_URLS,
	type ApiConnection,
	type ApiProvider
} from './api-connection';
import { answerPage, type PageAnswer, type PageRequest, type PageTranslator } from './page-prompt';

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

function translatorError(error: unknown, provider: ApiProvider): unknown {
	if (!APICallError.isInstance(error)) return error;
	const name = API_PROVIDER_NAMES[provider];
	if (error.statusCode === undefined) {
		// An unreachable local server usually has the wrong address; a provider on the internet, a
		// connection problem.
		return new ApiTranslatorError(
			`Could not reach ${name}: ${error.message}`,
			isLocalServer(provider)
		);
	}
	return new ApiTranslatorError(
		`${name} answered HTTP ${error.statusCode}: ${error.message}`,
		SETTINGS_STATUSES.has(error.statusCode)
	);
}

/**
 * Translates a whole page per request through the provider the user configured, with their own
 * key. Only the page's text and the series context leave the device; the key goes in a header.
 */
export class ApiTranslator implements PageTranslator {
	private readonly model: LanguageModel;
	private readonly provider: ApiProvider;

	/** `connection` must be complete: `missingApiSetting` returns `undefined` for it. */
	constructor(connection: ApiConnection) {
		this.model = languageModel(connection);
		this.provider = connection.provider;
	}

	translatePage(request: PageRequest): Promise<PageAnswer> {
		return answerPage(request, async ({ prompt, stream }) => {
			const result = streamText({
				model: this.model,
				instructions: prompt.system,
				prompt: prompt.user,
				output: Output.object({ schema: prompt.apiOutput }),
				// streamText logs every error to the console unless `onError` is set. The loop below
				// gets each error from the stream and throws it instead.
				onError: () => {}
			});
			let answer = '';
			try {
				for await (const part of result.stream) {
					if (part.type === 'text-delta') {
						answer += part.text;
						stream.write(part.text);
					} else if (part.type === 'error') {
						throw part.error;
					}
				}
			} catch (error) {
				throw translatorError(error, this.provider);
			}
			return answer;
		});
	}
}
