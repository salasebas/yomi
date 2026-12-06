import {
	DEFAULT_SOURCE_LANGUAGE,
	LOCAL_MODELS,
	SOURCE_LANGUAGES,
	TARGET_LANGUAGES,
	type SourceLanguage
} from '@yomi/engine';
import type { ReaderSettings } from '@yomi/reader';
import { TRANSLATORS } from '@yomi/reader/job';
import { z } from 'zod';

const DEFAULT_LOCAL_MODEL = LOCAL_MODELS[0]?.id ?? '';

export const Settings = z.object({
	enabled: z.boolean().catch(true),
	targetLanguage: z
		.enum(TARGET_LANGUAGES)
		.catch(() => (navigator.language.startsWith('es') ? 'es' : 'en')),
	translator: z.enum(TRANSLATORS).catch('chrome'),
	localModel: z.string().catch(DEFAULT_LOCAL_MODEL),
	/** Hostnames where images translate as they scroll into view. */
	autoTranslateSites: z.array(z.string()).catch([]),
	/** The language of each site whose comics are not in Japanese, by hostname. */
	siteLanguages: z.record(z.string(), z.enum(SOURCE_LANGUAGES)).catch({}),
	onboarded: z.boolean().catch(false)
});

export type Settings = z.infer<typeof Settings>;

const KEY = 'settings';

/** Settings from `chrome.storage.local`; missing or invalid fields take their defaults. */
export async function loadSettings(): Promise<Settings> {
	const stored = await browser.storage.local.get(KEY);
	return Settings.parse(stored[KEY] ?? {});
}

export async function saveSettings(changes: Partial<Settings>): Promise<Settings> {
	const next = Settings.parse({ ...(await loadSettings()), ...changes });
	await browser.storage.local.set({ [KEY]: next });
	return next;
}

export function watchSettings(listener: (settings: Settings) => void): () => void {
	const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
		if (area === 'local' && KEY in changes) listener(Settings.parse(changes[KEY]?.newValue ?? {}));
	};
	browser.storage.onChanged.addListener(onChanged);
	return () => browser.storage.onChanged.removeListener(onChanged);
}

export function isAutoTranslated(settings: Settings, hostname: string): boolean {
	return settings.autoTranslateSites.includes(hostname);
}

export function siteLanguage(settings: Settings, hostname: string): SourceLanguage {
	return settings.siteLanguages[hostname] ?? DEFAULT_SOURCE_LANGUAGE;
}

/** `siteLanguages` with `hostname` set to `language`; Japanese, the default, is not stored. */
export function withSiteLanguage(
	settings: Settings,
	hostname: string,
	language: SourceLanguage
): Settings['siteLanguages'] {
	const { [hostname]: _, ...others } = settings.siteLanguages;
	return language === DEFAULT_SOURCE_LANGUAGE ? others : { ...others, [hostname]: language };
}

/** The languages Yomi reads on some site: Japanese, and each language a site is set to. */
export function languagesInUse(settings: Settings): SourceLanguage[] {
	const used = new Set<SourceLanguage>(Object.values(settings.siteLanguages));
	return SOURCE_LANGUAGES.filter(
		(language) => language === DEFAULT_SOURCE_LANGUAGE || used.has(language)
	);
}

/** What the reader on `hostname` works with. */
export function readerSettings(settings: Settings, hostname: string): ReaderSettings {
	const language = siteLanguage(settings, hostname);
	return {
		sourceLanguageOf: () => language,
		targetLanguage: settings.targetLanguage,
		translator: settings.translator,
		localModel: settings.localModel,
		autoTranslate: isAutoTranslated(settings, hostname)
	};
}

/** The hostname Yomi keys per-site settings by, for web pages only. */
export function siteOf(url: string | undefined): string | undefined {
	if (!url) return undefined;
	const parsed = URL.parse(url);
	return parsed && (parsed.protocol === 'https:' || parsed.protocol === 'http:')
		? parsed.hostname
		: undefined;
}
