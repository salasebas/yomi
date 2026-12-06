/// <reference types="dom-chromium-ai" />
import type { ProgressListener } from '../storage/model-store';
import type { SourceLanguage, TargetLanguage } from './languages';

/** `Availability` from Chrome's Translator API, or `unsupported` where the API is missing. */
export type ChromeTranslatorAvailability = Availability | 'unsupported';

/** A pair of languages Chrome's translator translates between. */
export interface LanguagePair {
	readonly source: SourceLanguage;
	readonly target: TargetLanguage;
}

export async function chromeTranslatorAvailability(
	pair: LanguagePair
): Promise<ChromeTranslatorAvailability> {
	if (!('Translator' in globalThis)) return 'unsupported';
	return Translator.availability({ sourceLanguage: pair.source, targetLanguage: pair.target });
}

/**
 * Creates a Chrome translator, downloading the language pack when needed. Chrome requires a user
 * gesture for that download, so call it from a click handler when availability is `downloadable`.
 */
export function createChromeTranslator(
	pair: LanguagePair,
	onProgress?: ProgressListener
): Promise<Translator> {
	return Translator.create({
		sourceLanguage: pair.source,
		targetLanguage: pair.target,
		monitor(monitor) {
			monitor.addEventListener('downloadprogress', (event) => {
				onProgress?.({ loaded: event.loaded, total: event.total });
			});
		}
	});
}

const translators = new Map<string, Promise<Translator>>();

/** Translates each text on its own with Chrome's on-device translator. */
export async function translateWithChrome(
	texts: readonly string[],
	pair: LanguagePair
): Promise<string[]> {
	const key = `${pair.source}-${pair.target}`;
	let translator = translators.get(key);
	if (!translator) {
		translator = createChromeTranslator(pair);
		translators.set(key, translator);
		translator.catch(() => translators.delete(key));
	}
	const ready = await translator;
	const results: string[] = [];
	for (const text of texts) results.push(await ready.translate(text));
	return results;
}
