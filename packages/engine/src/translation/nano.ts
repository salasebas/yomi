import type { NanoFallback, TranslationProvenance } from './provenance';
import type { PageTranslate } from '../pipeline';
import { locateSeries, nanoSeriesKey, withSeriesContext } from './series';
import type { ProgressListener } from '../storage/model-store';
import {
	chromeTranslatorAvailability,
	translateWithChrome,
	type ChromeTranslatorAvailability
} from './chrome';
import { SOURCE_LANGUAGE, type TargetLanguage } from './languages';
import {
	recentDialogue,
	validatePageAnswer,
	TranslationFormatError,
	type PageAnswer,
	type PageRequest
} from './page-prompt';

const prompts = {
	es: {
		system:
			'Traduce una página de manga del japonés al español natural. Los textos numerados están en orden de lectura y pueden ser partes de una misma frase. Devuelve únicamente un objeto JSON con una traducción por número. Conserva las voces y los nombres y no añadas explicaciones. Distingue quién habla, a quién y de quién. Usa el género que indica el diálogo. Si no hay pistas suficientes, elige una construcción natural sin especificar el género. Respeta el sentido y la persona gramatical.',
		history: 'Páginas previas, solo como contexto. No las traduzcas:',
		page: 'Página actual:'
	},
	en: {
		system:
			'Translate a manga page from Japanese into natural English. The numbered texts are in reading order and can be parts of one sentence. Return only a JSON object with one translation per number. Preserve voices and names without adding explanations. Distinguish the speaker, the listener and the person being discussed. Use the gender indicated by the dialogue. When clues are insufficient, use natural gender-neutral phrasing. Preserve meaning and grammatical person.',
		history: 'Previous pages for context only. Do not translate them:',
		page: 'Current page:'
	}
};

function options(target: TargetLanguage): LanguageModelCreateCoreOptions {
	return {
		samplingMode: 'most-predictable',
		expectedInputs: [{ type: 'text', languages: [target, SOURCE_LANGUAGE] }],
		expectedOutputs: [{ type: 'text', languages: [target] }]
	};
}

export async function nanoAvailability(
	target: TargetLanguage
): Promise<ChromeTranslatorAvailability> {
	const status = await checkNano(target);
	return status === 'availability-timeout' || status === 'failed' ? 'unavailable' : status;
}

async function checkNano(
	target: TargetLanguage,
	signal?: AbortSignal
): Promise<ChromeTranslatorAvailability | 'availability-timeout' | 'failed'> {
	if (typeof LanguageModel === 'undefined') return 'unsupported';
	const deadline = Promise.withResolvers<'availability-timeout'>();
	const timer = setTimeout(() => deadline.resolve('availability-timeout'), 3000);
	const abort = () => deadline.reject(signal?.reason);
	signal?.addEventListener('abort', abort);
	try {
		return await Promise.race([LanguageModel.availability(options(target)), deadline.promise]);
	} catch {
		signal?.throwIfAborted();
		return 'failed';
	} finally {
		signal?.removeEventListener('abort', abort);
		clearTimeout(timer);
	}
}

/** Call from a user gesture so Chrome can download the model. */
export async function downloadNano(
	target: TargetLanguage,
	onProgress: ProgressListener,
	signal?: AbortSignal
): Promise<void> {
	const session = await LanguageModel.create({
		...options(target),
		signal,
		monitor(monitor) {
			monitor.addEventListener('downloadprogress', ({ loaded, total }) =>
				onProgress({ loaded, total })
			);
		}
	});
	session.destroy();
}

export class NanoSetupError extends Error {}

async function requirePack(target: TargetLanguage): Promise<void> {
	if ((await chromeTranslatorAvailability(target)) !== 'available') {
		throw new NanoSetupError(
			"Gemini Nano couldn't translate this page. Set up Gemini Nano or download Chrome's language pack in Settings."
		);
	}
}

export async function prepareNano(
	pageUrl: string,
	target: TargetLanguage,
	signal?: AbortSignal,
	incognito = false,
	onResult?: (result: TranslationProvenance) => void
): Promise<PageTranslate> {
	signal?.throwIfAborted();
	const checking = performance.now();
	const status = await checkNano(target, signal);
	const ready = status === 'available';
	const checkMs = performance.now() - checking;
	signal?.throwIfAborted();
	if (!ready) await requirePack(target);
	signal?.throwIfAborted();
	const page = locateSeries(pageUrl);
	const location = { ...page, series: nanoSeriesKey(page.series, target) };
	return withSeriesContext(
		location,
		target,
		{
			async translatePage(request) {
				signal?.throwIfAborted();
				const attempt: NanoAttempt = ready
					? await tryNano(request, signal)
					: {
							reason:
								status === 'availability-timeout' || status === 'failed' ? status : 'unavailable',
							elapsedMs: checkMs
						};
				signal?.throwIfAborted();
				if ('answer' in attempt) {
					onResult?.({ actual: 'nano', elapsedMs: attempt.elapsedMs });
					return attempt.answer;
				}
				if (ready) await requirePack(target);
				signal?.throwIfAborted();
				const start = performance.now();
				const translations = await translateWithChrome(request.texts, target);
				signal?.throwIfAborted();
				onResult?.({ actual: 'chrome', elapsedMs: performance.now() - start, fallback: attempt });
				return { translations };
			}
		},
		incognito
	);
}

type NanoAttempt = NanoFallback | { answer: PageAnswer; elapsedMs: number };

async function tryNano(request: PageRequest, cancel?: AbortSignal): Promise<NanoAttempt> {
	const start = performance.now();
	const timeout = AbortSignal.timeout(30_000);
	try {
		const answer = await promptPage(request, cancel ? AbortSignal.any([cancel, timeout]) : timeout);
		return { answer, elapsedMs: performance.now() - start };
	} catch (error) {
		cancel?.throwIfAborted();
		const elapsedMs = performance.now() - start;
		if (timeout.aborted || (error instanceof DOMException && error.name === 'TimeoutError'))
			return { reason: 'timeout', elapsedMs };
		if (error instanceof TranslationFormatError || error instanceof SyntaxError)
			return { reason: 'rejected', elapsedMs };
		return { reason: 'failed', elapsedMs };
	}
}

async function wrongLanguage(
	lines: readonly string[],
	target: TargetLanguage,
	signal: AbortSignal
): Promise<boolean> {
	const text = lines.join('\n');
	if (
		text.length < 80 ||
		typeof LanguageDetector === 'undefined' ||
		(await LanguageDetector.availability()) !== 'available'
	)
		return false;
	const detector = await LanguageDetector.create({ signal });
	try {
		const [best] = await detector.detect(text, { signal });
		return (
			best?.confidence !== undefined &&
			best.confidence >= 0.6 &&
			best.detectedLanguage === (target === 'es' ? 'en' : 'es')
		);
	} finally {
		detector.destroy();
	}
}

async function promptPage(
	{ target, texts, context }: PageRequest,
	signal: AbortSignal
): Promise<PageAnswer> {
	const instructions = prompts[target];
	const history = recentDialogue(context);
	const page = texts.map((text, index) => `${index + 1}. ${text}`).join('\n');
	const message =
		(history ? instructions.history + '\n' + history + '\n\n' : '') +
		instructions.page +
		'\n' +
		page;
	const keys = texts.map((_, index) => String(index + 1));

	const session = await LanguageModel.create({
		...options(target),
		initialPrompts: [{ role: 'system', content: instructions.system }],
		signal
	});
	try {
		const raw = await session.prompt(message, {
			responseConstraint: {
				type: 'object',
				properties: Object.fromEntries(keys.map((key) => [key, { type: 'string' }])),
				required: keys,
				additionalProperties: false
			},
			signal
		});
		const translations: unknown = JSON.parse(raw);
		const answer = validatePageAnswer({ translations }, texts, false);
		if (
			answer.translations.some((line) =>
				/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]|\p{L}(?:\/[oa]s?\b|\([oa]s?\))/iu.test(
					line
				)
			)
		) {
			throw new TranslationFormatError('Untranslated text or unresolved gender alternative');
		}
		if (await wrongLanguage(answer.translations, target, signal).catch(() => false))
			throw new TranslationFormatError('The model answered in the wrong language');
		signal.throwIfAborted();
		return answer;
	} finally {
		session.destroy();
	}
}
