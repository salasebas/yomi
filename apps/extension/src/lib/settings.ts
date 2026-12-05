import { LOCAL_MODELS, TARGET_LANGUAGES } from '@yomi/engine';
import { z } from 'zod';

export const TRANSLATORS = ['chrome', 'local'] as const;
export type TranslatorKind = (typeof TRANSLATORS)[number];

export const TRANSLATOR_NAMES: Record<TranslatorKind, string> = {
	chrome: "Chrome's translator",
	local: 'Local model'
};

export function isTranslatorKind(value: unknown): value is TranslatorKind {
	return TRANSLATORS.some((kind) => kind === value);
}

const DEFAULT_LOCAL_MODEL = LOCAL_MODELS[0]?.id ?? '';

export const Settings = z.object({
	targetLanguage: z
		.enum(TARGET_LANGUAGES)
		.catch(() => (navigator.language.startsWith('es') ? 'es' : 'en')),
	translator: z.enum(TRANSLATORS).catch('chrome'),
	localModel: z.string().catch(DEFAULT_LOCAL_MODEL),
	/** Hostnames where images translate as they scroll into view. */
	autoTranslateSites: z.array(z.string()).catch([]),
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

/** The hostname Yomi keys per-site settings by, for web pages only. */
export function siteOf(url: string | undefined): string | undefined {
	if (!url) return undefined;
	const parsed = URL.parse(url);
	return parsed && (parsed.protocol === 'https:' || parsed.protocol === 'http:')
		? parsed.hostname
		: undefined;
}
