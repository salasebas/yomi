export const SOURCE_LANGUAGE = 'ja';

export const TARGET_LANGUAGES = ['en', 'es'] as const;

export type TargetLanguage = (typeof TARGET_LANGUAGES)[number];

export const LANGUAGE_NAMES: Record<TargetLanguage | typeof SOURCE_LANGUAGE, string> = {
	ja: 'Japanese',
	en: 'English',
	es: 'Spanish'
};

export function isTargetLanguage(value: unknown): value is TargetLanguage {
	return TARGET_LANGUAGES.some((language) => language === value);
}
