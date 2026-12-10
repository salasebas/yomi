import { LOCAL_MODELS, TARGET_LANGUAGES } from '@yomi/engine';
import type { ReaderSettings } from '@yomi/reader';
import { TRANSLATORS } from '@yomi/reader/job';
import { z } from 'zod';

const DEFAULT_LOCAL_MODEL = LOCAL_MODELS[0]?.id ?? '';

/** How the files page lays out a volume: one long column, or one or two pages at a time. */
export const READING_LAYOUTS = ['strip', 'single', 'double'] as const;
export type ReadingLayout = (typeof READING_LAYOUTS)[number];

/** The way the files page turns pages: right to left for manga, left to right for comics. */
export const READING_DIRECTIONS = ['rtl', 'ltr'] as const;
export type ReadingDirection = (typeof READING_DIRECTIONS)[number];

export const Settings = z.object({
	enabled: z.boolean().catch(true),
	targetLanguage: z
		.enum(TARGET_LANGUAGES)
		.catch(() => (navigator.language.startsWith('es') ? 'es' : 'en')),
	translator: z.enum(TRANSLATORS).catch('chrome'),
	localModel: z.string().catch(DEFAULT_LOCAL_MODEL),
	/** Hostnames where images translate as they scroll into view. */
	autoTranslateSites: z.array(z.string()).catch([]),
	hoverButtons: z.boolean().catch(true),
	readingLayout: z.enum(READING_LAYOUTS).catch('single'),
	readingDirection: z.enum(READING_DIRECTIONS).catch('rtl'),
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

/** What the reader on `hostname` works with. */
export function readerSettings(settings: Settings, hostname: string): ReaderSettings {
	return { ...volumeReaderSettings(settings), autoTranslate: isAutoTranslated(settings, hostname) };
}

/** What the reader of the files page works with. It translates ahead of the reader itself, not on scroll. */
export function volumeReaderSettings(settings: Settings): ReaderSettings {
	return {
		targetLanguage: settings.targetLanguage,
		translator: settings.translator,
		localModel: settings.localModel,
		autoTranslate: false,
		hoverButtons: settings.hoverButtons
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
