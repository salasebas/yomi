import type {
	ChatCompletionFinishReason,
	CompletionUsage,
	MLCEngine,
	ModelRecord
} from '@mlc-ai/web-llm';
import { downloadModel, type ModelDefinition, type ProgressListener } from '../storage/model-store';
import qwen3_4b from './local-models/Qwen3-4B-q4f16_1-MLC.json';
import { QWEN3_4B_LIBRARY, type ModelLibrary } from './model-libraries';
import { chapterBatches, EMPTY_NOTES, mergeNotes, type ChapterNotes } from './chapter';
import { buildChapterPrompt, parseChapterAnswer } from './chapter-prompt';
import type { TargetLanguage } from './languages';
import {
	answerPage,
	TranslationFormatError,
	type ModelPrompt,
	type PageAnswerStream,
	type PageAnswer,
	type PageRequest,
	type PageTranslator
} from './page-prompt';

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
export class LocalTranslator implements PageTranslator {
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

	/** Translates the texts of one page in one request. */
	translatePage(request: PageRequest): Promise<PageAnswer> {
		return answerPage(request, (input) => this.generate(input));
	}

	/**
	 * Reads the texts of a chapter's pages, in reading order and a few pages per request, and
	 * returns the notes the model takes on them. `onBatch` gets the number of requests done and
	 * their total, before the first and after each one. Aborting `signal` stops the request that
	 * is running.
	 */
	async readChapter(input: {
		pages: readonly (readonly string[])[];
		target: TargetLanguage;
		signal: AbortSignal;
		onBatch: (done: number, total: number) => void;
	}): Promise<ChapterNotes> {
		const batches = chapterBatches(input.pages);
		let notes = EMPTY_NOTES;
		input.onBatch(0, batches.length);
		for (const [index, lines] of batches.entries()) {
			input.signal.throwIfAborted();
			const update = await this.readBatch(
				buildChapterPrompt({ lines, notes, target: input.target }),
				input.signal
			);
			notes = mergeNotes(notes, update, lines);
			input.onBatch(index + 1, batches.length);
		}
		return notes;
	}

	private async readBatch(prompt: ModelPrompt, signal: AbortSignal): Promise<ChapterNotes> {
		const interrupt = () => void this.engine.interruptGenerate();
		signal.addEventListener('abort', interrupt);
		try {
			for (let attempt = 0; ; attempt++) {
				signal.throwIfAborted();
				const { answer } = await this.generate({ prompt, attempt });
				signal.throwIfAborted();
				try {
					return parseChapterAnswer(answer);
				} catch (error) {
					if (attempt || !(error instanceof TranslationFormatError)) throw error;
				}
			}
		} finally {
			signal.removeEventListener('abort', interrupt);
		}
	}

	private async generate({
		prompt,
		stream,
		attempt
	}: {
		prompt: ModelPrompt;
		stream?: PageAnswerStream;
		attempt: number;
	}) {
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
		let answer = '';
		let finishReason: ChatCompletionFinishReason | undefined;
		let usage: CompletionUsage | undefined;
		for await (const chunk of chunks) {
			const choice = chunk.choices[0];
			const delta = choice?.delta.content ?? '';
			answer += delta;
			stream?.write(delta);
			finishReason = choice?.finish_reason ?? finishReason;
			usage = chunk.usage ?? usage;
		}
		this.onReply?.({ attempt, ms: performance.now() - start, finishReason, usage, answer });
		return { answer, finishReason };
	}

	async unload(): Promise<void> {
		await this.engine.unload();
	}
}
