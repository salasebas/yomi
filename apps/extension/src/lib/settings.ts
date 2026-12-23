import {
	findLocalModel,
	LOCAL_MODELS,
	NO_NOTES,
	RESULT_LIFETIMES,
	TARGET_LANGUAGES,
	TranslationNotes
} from '@yomi/engine';
import type { ReaderSettings } from '@yomi/reader';
import { TRANSLATORS } from '@yomi/reader/job';
import { LetteringPreferences } from '@yomi/reader/lettering';
import { z } from 'zod';

const DEFAULT_LOCAL_MODEL = LOCAL_MODELS[0]?.id ?? '';

export const Settings = z.object({
	enabled: z.boolean().catch(true),
	targetLanguage: z
		.enum(TARGET_LANGUAGES)
		.catch(() => (navigator.language.startsWith('es') ? 'es' : 'en')),
	translator: z.enum(TRANSLATORS).catch('chrome'),
	localModel: z
		.string()
		.refine((id) => findLocalModel(id) !== undefined)
		.catch(DEFAULT_LOCAL_MODEL),
	resultLifetime: z.enum(RESULT_LIFETIMES).catch('forever'),
	notes: TranslationNotes.catch(NO_NOTES),
	/** Hostnames where images translate as they scroll into view. */
	autoTranslateSites: z.array(z.string()).catch([]),
	hoverButtons: z.boolean().catch(true),
	termButton: z.boolean().catch(true),
	downloadButton: z.boolean().catch(true),
	bubblesOnly: z.boolean().catch(false),
	lettering: LetteringPreferences.catch(() => LetteringPreferences.parse({})),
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
	return {
		targetLanguage: settings.targetLanguage,
		translator: settings.translator,
		localModel: settings.localModel,
		notes: settings.notes,
		resultLifetime: settings.resultLifetime,
		autoTranslate: isAutoTranslated(settings, hostname),
		hoverButtons: settings.hoverButtons,
		termButton: settings.termButton,
		downloadButton: settings.downloadButton,
		bubblesOnly: settings.bubblesOnly,
		lettering: settings.lettering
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
