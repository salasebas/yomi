/// <reference types="dom-chromium-ai" />
import type { ProgressListener } from '../storage/model-store';
import { SOURCE_LANGUAGE, type TargetLanguage } from './languages';

/** `Availability` from Chrome's Translator API, or `unsupported` where the API is missing. */
export type ChromeTranslatorAvailability = Availability | 'unsupported';

export async function chromeTranslatorAvailability(
	target: TargetLanguage
): Promise<ChromeTranslatorAvailability> {
	if (!('Translator' in globalThis)) return 'unsupported';
	return Translator.availability({ sourceLanguage: SOURCE_LANGUAGE, targetLanguage: target });
}

/**
 * Creates a Chrome translator, downloading the language pack when needed. Chrome requires a user
 * gesture for that download, so call it from a click handler when availability is `downloadable`.
 */
export function createChromeTranslator(
	target: TargetLanguage,
	onProgress?: ProgressListener,
	signal?: AbortSignal
): Promise<Translator> {
	return Translator.create({
		signal,
		sourceLanguage: SOURCE_LANGUAGE,
		targetLanguage: target,
		monitor(monitor) {
			monitor.addEventListener('downloadprogress', (event) => {
				onProgress?.({ loaded: event.loaded, total: event.total });
			});
		}
	});
}

const translators = new Map<TargetLanguage, Promise<Translator>>();

/** Translates each text on its own with Chrome's on-device translator. */
export async function translateWithChrome(
	texts: readonly string[],
	target: TargetLanguage
): Promise<string[]> {
	let translator = translators.get(target);
	if (!translator) {
		translator = createChromeTranslator(target);
		translators.set(target, translator);
		translator.catch(() => translators.delete(target));
	}
	const ready = await translator;
	const results: string[] = [];
	for (const text of texts) results.push(await ready.translate(text));
	return results;
}
