import type {
	ChatCompletionFinishReason,
	CompletionUsage,
	MLCEngine,
	ModelRecord
} from '@mlc-ai/web-llm';
import { downloadModel, type ModelDefinition, type ProgressListener } from '../storage/model-store';
import type { TargetLanguage } from './languages';
import qwen3_4b from './local-models/Qwen3-4B-q4f16_1-MLC.json';
import { QWEN3_4B_LIBRARY, type ModelLibrary } from './model-libraries';
import {
	buildBubblePrompt,
	buildPagePrompt,
	parseBubbleAnswer,
	parsePageAnswer,
	TranslationFormatError,
	type PageAnswer,
	type PagePrompt
} from './page-prompt';
import { needsRefresh, type SeriesContext } from './series';

/** A WebLLM model whose files are pinned and verified like every other model. */
export interface LocalModel extends ModelDefinition {
	/** Base URL of the weights, pinned to a commit; WebLLM keys its caches by it. */
	readonly baseUrl: string;
	readonly library: ModelLibrary;
	readonly vramMB: number;
}

interface PinnedRepository {
	readonly repo: string;
	readonly commit: string;
	readonly files: readonly { path: string; sha256: string; size: number; cache: string }[];
}

function localModel(input: {
	pinned: PinnedRepository;
	name: string;
	license: string;
	library: LocalModel['library'];
	vramMB: number;
}): LocalModel {
	const baseUrl = `https://huggingface.co/${input.pinned.repo}/resolve/${input.pinned.commit}/`;
	return {
		id: input.pinned.repo.split('/')[1] ?? input.pinned.repo,
		name: input.name,
		license: input.license,
		source: `https://huggingface.co/${input.pinned.repo}`,
		baseUrl,
		library: input.library,
		vramMB: input.vramMB,
		files: input.pinned.files.map((file) => ({
			url: `${baseUrl}${file.path}`,
			sha256: file.sha256,
			size: file.size,
			cache: `webllm/${file.cache}`
		}))
	};
}

export const LOCAL_MODELS: readonly LocalModel[] = [
	localModel({
		pinned: qwen3_4b,
		name: 'Qwen3 4B',
		license: 'Apache-2.0',
		vramMB: 3432,
		library: QWEN3_4B_LIBRARY
	})
];

export function findLocalModel(id: string): LocalModel | undefined {
	return LOCAL_MODELS.find((model) => model.id === id);
}

function sri(sha256Hex: string): string {
	const bytes = sha256Hex.match(/../g)?.map((pair) => Number.parseInt(pair, 16)) ?? [];
	return `sha256-${btoa(String.fromCharCode(...bytes))}`;
}

/** One answer from the model, with WebLLM's token counts and speeds. */
export interface LocalModelReply {
	readonly attempt: number;
	readonly ms: number;
	readonly finishReason: ChatCompletionFinishReason | undefined;
	readonly usage: CompletionUsage | undefined;
	readonly answer: string | null | undefined;
}

export type ReplyListener = (reply: LocalModelReply) => void;

/** Translates a whole page per request with a local LLM on WebGPU through WebLLM. */
export class LocalTranslator {
	private constructor(
		readonly model: LocalModel,
		private readonly engine: MLCEngine,
		private readonly onReply: ReplyListener | undefined
	) {}

	/**
	 * Downloads and verifies the weights into the caches WebLLM reads, then loads the model.
	 * `libraryUrl` is where the app serves `model.library.file`. `onReply` receives every answer
	 * the model gives, for measuring it.
	 */
	static async load(
		model: LocalModel,
		libraryUrl: string,
		listeners: { onProgress?: ProgressListener; onReply?: ReplyListener } = {}
	): Promise<LocalTranslator> {
		const { onProgress, onReply } = listeners;
		await downloadModel(model, { onProgress });
		const { MLCEngine } = await import('@mlc-ai/web-llm');
		const record: ModelRecord = {
			model: model.baseUrl,
			model_id: model.id,
			model_lib: libraryUrl,
			vram_required_MB: model.vramMB,
			overrides: { context_window_size: 4096 },
			integrity: { model_lib: sri(model.library.sha256) }
		};
		const engine = new MLCEngine({ appConfig: { model_list: [record] } });
		await engine.reload(model.id);
		return new LocalTranslator(model, engine, onReply);
	}

	async translatePage(input: {
		texts: readonly string[];
		target: TargetLanguage;
		context: SeriesContext;
	}): Promise<PageAnswer> {
		const refresh = needsRefresh(input.context);
		return this.complete(buildPagePrompt({ ...input, refresh }), (answer) =>
			parsePageAnswer(answer, input.texts, refresh)
		);
	}

	/** Translates text `index` again, with the page's other texts and translations as context. */
	async translateBubble(input: {
		texts: readonly string[];
		translations: readonly string[];
		index: number;
		target: TargetLanguage;
		context: SeriesContext;
	}): Promise<string> {
		return this.complete(buildBubblePrompt(input), (answer) =>
			parseBubbleAnswer(answer, input.texts[input.index] ?? '')
		);
	}

	/** Asks for an answer held to the prompt's schema, and retries once if it does not parse. */
	private async complete<T>(prompt: PagePrompt, parse: (answer: string) => T): Promise<T> {
		let lastError: unknown;
		for (let attempt = 0; attempt < 2; attempt++) {
			const start = performance.now();
			const reply = await this.engine.chat.completions.create({
				messages: [
					{ role: 'system', content: prompt.system },
					{ role: 'user', content: prompt.user }
				],
				temperature: 0.3,
				max_tokens: prompt.maxTokens,
				response_format: { type: 'json_object', schema: prompt.schema },
				extra_body: { enable_thinking: false }
			});
			const choice = reply.choices[0];
			this.onReply?.({
				attempt,
				ms: performance.now() - start,
				finishReason: choice?.finish_reason,
				usage: reply.usage,
				answer: choice?.message.content
			});
			try {
				return parse(choice?.message.content ?? '');
			} catch (error) {
				if (!(error instanceof TranslationFormatError)) throw error;
				console.warn('Yomi: unexpected answer from the local model', {
					attempt,
					finishReason: choice?.finish_reason,
					usage: reply.usage,
					answer: choice?.message.content
				});
				lastError = error;
			}
		}
		throw lastError;
	}

	async unload(): Promise<void> {
		await this.engine.unload();
	}
}
