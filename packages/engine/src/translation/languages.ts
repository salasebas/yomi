/** Languages Yomi reads, as BCP 47 tags that Chrome's Translator API accepts. */
export const SOURCE_LANGUAGES = ['ja', 'ko', 'zh'] as const;

export type SourceLanguage = (typeof SOURCE_LANGUAGES)[number];

export const DEFAULT_SOURCE_LANGUAGE: SourceLanguage = 'ja';

export const TARGET_LANGUAGES = ['en', 'es'] as const;

export type TargetLanguage = (typeof TARGET_LANGUAGES)[number];

export const LANGUAGE_NAMES: Record<SourceLanguage | TargetLanguage, string> = {
	ja: 'Japanese',
	ko: 'Korean',
	zh: 'Chinese',
	en: 'English',
	es: 'Spanish'
};

/** What joins two lines or two text boxes of one bubble: Korean separates words with spaces. */
export const LINE_SEPARATORS: Record<SourceLanguage, string> = { ja: '', ko: ' ', zh: '' };

export function isSourceLanguage(value: unknown): value is SourceLanguage {
	return SOURCE_LANGUAGES.some((language) => language === value);
}

export function isTargetLanguage(value: unknown): value is TargetLanguage {
	return TARGET_LANGUAGES.some((language) => language === value);
}
