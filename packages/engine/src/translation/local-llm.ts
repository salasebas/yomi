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
	buildPagePrompt,
	PageAnswerStream,
	parsePageAnswer,
	TranslationFormatError,
	type PageAnswer,
	type TranslationListener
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
	readonly answer: string;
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
	 * `libraryUrl` is where the app serves `modelLibraryPath(model.library)`. `onReply` receives
	 * every answer the model gives, for measuring it.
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

	/**
	 * Translates the texts of one page in one request. `onTranslation` gets each translation as
	 * soon as the model has written it; when the answer fails its check, the retry reports every
	 * text again.
	 */
	async translatePage(input: {
		texts: readonly string[];
		target: TargetLanguage;
		context: SeriesContext;
		onTranslation: TranslationListener;
	}): Promise<PageAnswer> {
		const refresh = needsRefresh(input.context);
		const prompt = buildPagePrompt({ ...input, refresh });
		let lastError: unknown;
		for (let attempt = 0; attempt < 2; attempt++) {
			const start = performance.now();
			const chunks = await this.engine.chat.completions.create({
				messages: [
					{ role: 'system', content: prompt.system },
					{ role: 'user', content: prompt.user }
				],
				temperature: 0.3,
				max_tokens: prompt.maxTokens,
				response_format: { type: 'json_object', schema: prompt.schema },
				extra_body: { enable_thinking: false },
				stream: true,
				stream_options: { include_usage: true }
			});
			const stream = new PageAnswerStream(input.texts, input.onTranslation);
			let answer = '';
			let finishReason: ChatCompletionFinishReason | undefined;
			let usage: CompletionUsage | undefined;
			for await (const chunk of chunks) {
				const choice = chunk.choices[0];
				const delta = choice?.delta.content ?? '';
				answer += delta;
				stream.write(delta);
				finishReason = choice?.finish_reason ?? finishReason;
				usage = chunk.usage ?? usage;
			}
			this.onReply?.({ attempt, ms: performance.now() - start, finishReason, usage, answer });
			try {
				return parsePageAnswer(answer, input.texts, refresh);
			} catch (error) {
				if (!(error instanceof TranslationFormatError)) throw error;
				console.warn('Yomi: unexpected answer from the local model', {
					attempt,
					finishReason,
					usage,
					answer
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
