import {
	chromeTranslatorAvailability,
	clearCachedPages,
	clearSeriesContexts,
	detectExecutionProvider,
	downloadModel,
	listGlossaryTerms,
	missingApiSetting,
	LOCAL_MODELS,
	nanoAvailability,
	NO_NOTES,
	pipelineModels,
	PipelineModels,
	readPage,
	type TranslationProvenance
} from '@yomi/engine';
import type { JobResult } from '@yomi/reader/job';
import { fetchImage, JobRunner, toJobError, type JobRunnerOptions } from '@yomi/reader/run-job';
import { z } from 'zod';
import { readApiConnection } from '../../src/lib/messages';

const model = LOCAL_MODELS.find(({ name }) => name === 'Qwen3 4B');
if (!model) throw new Error('Missing Qwen3 4B');
const localModel = model.id;
const targetLanguage = 'es';

async function timed<T>(name: string, run: () => Promise<T>) {
	const start = performance.now();
	try {
		return await run();
	} finally {
		performance.measure(name, { start });
	}
}

if (typeof LanguageModel !== 'undefined') {
	const create = LanguageModel.create.bind(LanguageModel);
	LanguageModel.create = (options) => timed('nano-session', () => create(options));
	const prompt = LanguageModel.prototype.prompt;
	LanguageModel.prototype.prompt = function (input, options) {
		return timed('nano-prompt', () => prompt.call(this, input, options));
	};
}
if (typeof Translator !== 'undefined') {
	const create = Translator.create.bind(Translator);
	Translator.create = (options) => timed('chrome-session', () => create(options));
}

const Command = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('prepare') }),
	z.object({ kind: z.literal('provider') }),
	z.object({ kind: z.literal('resources') }),
	z.object({ kind: z.literal('read'), image: z.string().startsWith('data:image/jpeg;base64,') }),
	z.object({
		kind: z.literal('begin'),
		clearPages: z.boolean(),
		continueChapter: z.boolean().optional()
	}),
	z.object({
		kind: z.literal('text'),
		translator: z.enum(['chrome', 'nano', 'local', 'api']),
		target: z.enum(['en', 'es']).optional(),
		texts: z.array(z.string().min(1)).min(1)
	}),
	z.object({ kind: z.literal('image') })
]);

export type Command = z.infer<typeof Command>;

async function fingerprint(value: unknown): Promise<string> {
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(JSON.stringify(value))
	);
	return new Uint8Array(digest).toHex();
}

function quality(texts: readonly string[], translations: readonly string[]) {
	if (
		!texts.length ||
		translations.length !== texts.length ||
		translations.some((text) => !text.trim())
	)
		throw new Error('Incomplete page');
	return {
		lines: texts.length,
		japanese: translations.filter((line) =>
			/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(line)
		).length
	};
}

async function prepare() {
	if ((await listGlossaryTerms()).length) throw new Error('Use a clean benchmark profile');
	const provider = await detectExecutionProvider();
	for (const required of pipelineModels(provider)) await downloadModel(required);
	if (provider === 'webgpu' && model) await downloadModel(model);
	return {
		provider,
		crossOriginIsolated,
		cores: navigator.hardwareConcurrency,
		chrome: await chromeTranslatorAvailability(targetLanguage),
		nano: await nanoAvailability(targetLanguage),
		local: provider === 'webgpu' ? localModel : 'unavailable'
	};
}

export class BenchmarkRunner extends JobRunner {
	private probe?: typeof import('./allocations');
	private readonly vision = new PipelineModels();
	private image?: JobResult;
	private failure?: string;
	private readonly apiRequests = new Set<string>();
	private attempts = 0;
	private retries = 0;
	private lengthStops: number | null = null;
	private tokens: number | null = null;
	private firstTokenMs?: number;

	constructor(options: Pick<JobRunnerOptions, 'modelLibraryUrl'>) {
		super({
			...options,
			apiConnection: readApiConnection,
			onLocalReply: ({ attempt, finishReason, usage }) => {
				this.retries = attempt;
				const stops = attempt === 0 ? 0 : this.lengthStops;
				const tokens = attempt === 0 ? 0 : this.tokens;
				this.lengthStops =
					stops !== null && finishReason ? stops + Number(finishReason === 'length') : null;
				this.tokens = tokens !== null && usage ? tokens + usage.completion_tokens : null;
				if (attempt === 0 && usage) this.firstTokenMs = usage.extra.time_to_first_token_s * 1000;
			}
		});
		const fetch = globalThis.fetch;
		globalThis.fetch = (input, init) => {
			const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
			if (method.toUpperCase() === 'POST') {
				this.attempts++;
				this.apiRequests.add(
					input instanceof Request ? input.url : new URL(input, location.href).href
				);
			}
			return fetch(input, init);
		};
		chrome.runtime.onMessage.addListener((message, sender, respond) => {
			if (sender.url !== chrome.runtime.getURL('options.html')) return;
			const command = Command.safeParse(message);
			if (!command.success) return;
			this.command(command.data).then(respond, () => respond({ error: 'benchmark-failed' }));
			return true;
		});
	}

	override async run(...args: Parameters<JobRunner['run']>): Promise<JobResult> {
		try {
			this.image = await super.run(...args);
			return this.image;
		} catch (error) {
			this.failure = toJobError(error).code;
			throw error;
		}
	}

	private async command(command: Command) {
		switch (command.kind) {
			case 'prepare':
				return prepare();
			case 'provider': {
				const config = await readApiConnection();
				return missingApiSetting(config)
					? null
					: { provider: config.provider, model: config.model };
			}
			case 'resources':
				this.image = undefined;
				this.probe ??= await import('./allocations');
				return this.probe.allocations();
			case 'read': {
				const image = await fetchImage(command.image);
				try {
					const page = await readPage({
						image,
						models: this.vision,
						onEvent: () => {},
						bubblesOnly: false
					});
					return page.regions.map(({ source }) => source);
				} finally {
					image.close();
				}
			}
			case 'begin':
				if (command.clearPages) await clearCachedPages();
				if (!command.continueChapter) await clearSeriesContexts();
				this.probe?.beginAllocations();
				this.image = undefined;
				this.failure = undefined;
				this.attempts = 0;
				this.apiRequests.clear();
				this.retries = 0;
				this.lengthStops = null;
				this.tokens = null;
				this.firstTokenMs = undefined;
				performance.clearMeasures();
				performance.clearResourceTimings();
				return true;
			case 'text':
				return this.text(command);
			case 'image':
				return this.imageResult();
		}
	}

	private stats() {
		const measures = performance
			.getEntriesByType('measure')
			.filter(({ name }) => name.startsWith('yomi:'));
		const stages = Object.fromEntries(
			measures.map(({ name, duration }) => [name.slice(5), duration])
		);
		if (Object.keys(stages).length !== measures.length) throw new Error('Duplicate stage');
		const gap = (before: string, after: string) => {
			const a = measures.find(({ name }) => name === 'yomi:' + before);
			const b = measures.find(({ name }) => name === 'yomi:' + after);
			if (!a || !b) throw new Error('Missing vision stage');
			return b.startTime - a.startTime - a.duration;
		};
		const downloads = performance
			.getEntriesByType('resource')
			.filter(({ name }) => name.startsWith('https://') && !this.apiRequests.has(name));
		const sessions = (name: string) =>
			performance.getEntriesByName(name, 'measure').reduce((ms, entry) => ms + entry.duration, 0);
		return {
			stages,
			visionSetupMs: 'read' in stages ? gap('image', 'detect') + gap('detect', 'read') : undefined,
			retries: this.retries + Math.max(0, this.attempts - 1),
			lengthStops: this.lengthStops,
			firstTokenMs: this.firstTokenMs,
			tokens: this.tokens,
			downloads: downloads.length,
			chromeSessionMs: sessions('chrome-session'),
			nanoSessionMs: sessions('nano-session'),
			nanoPromptMs: sessions('nano-prompt')
		};
	}

	private async text({ translator, texts, target }: Extract<Command, { kind: 'text' }>) {
		let provenance: TranslationProvenance | undefined;
		let firstMs: number | undefined;
		const start = performance.now();
		try {
			const translate = await timed('yomi:prepare', () =>
				this.prepareTranslator(
					{
						translator,
						targetLanguage: target ?? targetLanguage,
						localModel,
						notes: NO_NOTES,
						pageUrl: 'https://reader.test/manga/1'
					},
					() => {},
					{ incognito: false },
					(result) => {
						provenance = result;
					}
				)
			);
			const translations = await timed('yomi:translate', () =>
				translate(texts, () => {
					firstMs ??= performance.now() - start;
				})
			);
			const totalMs = performance.now() - start;
			return {
				...this.stats(),
				...quality(texts, translations),
				translations,
				provenance,
				firstMs: firstMs ?? totalMs,
				totalMs,
				source: await fingerprint(texts)
			};
		} catch (error) {
			const totalMs = performance.now() - start;
			return { ...this.stats(), error: toJobError(error).code, firstMs, totalMs };
		}
	}

	private async imageResult() {
		const result = this.image;
		if (!result) return { ...this.stats(), error: this.failure ?? 'missing-result' };
		const texts = result.page.regions.map(({ source }) => source);
		return {
			...this.stats(),
			...quality(
				texts,
				result.page.regions.map(({ translation }) => translation)
			),
			selected: result.selected,
			saved: result.fromCache,
			provenance: result.provenance,
			source: await fingerprint(texts),
			page: await fingerprint([result.page, result.provenance]),
			patches: await fingerprint(result.patches)
		};
	}
}
