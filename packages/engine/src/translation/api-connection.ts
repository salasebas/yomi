import { z } from 'zod';

/** Providers that take an API key over HTTPS. Gemini has its own API; the others speak OpenAI's. */
const KEYED_PROVIDERS = ['gemini', 'openai', 'openrouter'] as const;
/** OpenAI-compatible servers that run on the user's computer, without a key. */
const LOCAL_SERVERS = ['ollama', 'lmstudio'] as const;

export const API_PROVIDERS = [...KEYED_PROVIDERS, ...LOCAL_SERVERS] as const;
export type ApiProvider = (typeof API_PROVIDERS)[number];

export const API_PROVIDER_NAMES: Record<ApiProvider, string> = {
	gemini: 'Gemini',
	openai: 'OpenAI',
	openrouter: 'OpenRouter',
	ollama: 'Ollama',
	lmstudio: 'LM Studio'
};

/** The endpoint of each OpenAI-compatible provider, and the default address of each local server. */
export const OPENAI_COMPATIBLE_URLS: Record<Exclude<ApiProvider, 'gemini'>, string> = {
	openai: 'https://api.openai.com/v1',
	openrouter: 'https://openrouter.ai/api/v1',
	ollama: 'http://localhost:11434/v1',
	lmstudio: 'http://localhost:1234/v1'
};

/**
 * Where the API translator sends bubble text. A provider on the internet needs the user's key; a
 * server on the user's computer needs its address instead. Fields may be empty while the user
 * fills them in; `missingApiSetting` names the first one a translation still needs.
 */
export const ApiConnection = z.discriminatedUnion('provider', [
	z.object({ provider: z.enum(KEYED_PROVIDERS), model: z.string(), apiKey: z.string() }),
	z.object({ provider: z.enum(LOCAL_SERVERS), model: z.string(), baseUrl: z.string() })
]);

export type ApiConnection = z.infer<typeof ApiConnection>;

export function isLocalServer(provider: ApiProvider): provider is (typeof LOCAL_SERVERS)[number] {
	return LOCAL_SERVERS.some((server) => server === provider);
}

/** A connection with empty fields, for when the user picks `provider`. */
export function newApiConnection(provider: ApiProvider): ApiConnection {
	return isLocalServer(provider)
		? { provider, model: '', baseUrl: OPENAI_COMPATIBLE_URLS[provider] }
		: { provider, model: '', apiKey: '' };
}

/** The setting a translation still needs, or `undefined` when the connection is complete. */
export function missingApiSetting(
	connection: ApiConnection
): 'API key' | 'server address' | 'model' | undefined {
	if ('apiKey' in connection && !connection.apiKey.trim()) return 'API key';
	if (
		'baseUrl' in connection &&
		!/^https?:$/.test(URL.parse(connection.baseUrl.trim())?.protocol ?? '')
	)
		return 'server address';
	if (!connection.model.trim()) return 'model';
	return undefined;
}
