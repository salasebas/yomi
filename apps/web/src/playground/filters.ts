import { LANGUAGES, SERIES, type Language, type Series } from './samples';

export const GROUPS = {
	published: 'Published',
	chapters: 'Chapters',
	color: 'Color',
	quality: 'Quality',
	horizontal: 'Horizontal',
	embeds: 'Embeds'
} as const;

export type Group = keyof typeof GROUPS;

/** What the filters know about one figure on the page. */
export interface Tags {
	readonly group: Group;
	readonly language: Language;
	readonly series: Series;
}

/** An empty list of groups, or `all`, matches everything. */
export interface Filters {
	readonly groups: readonly Group[];
	readonly language: Language | 'all';
	readonly series: Series | 'all';
}

export const NO_FILTERS: Filters = { groups: [], language: 'all', series: 'all' };

export function isGroup(value: string): value is Group {
	return Object.hasOwn(GROUPS, value);
}

export function isLanguage(value: string): value is Language {
	return Object.hasOwn(LANGUAGES, value);
}

export function isSeries(value: string): value is Series {
	return Object.hasOwn(SERIES, value);
}

export function matches(tags: Tags, filters: Filters): boolean {
	return (
		(filters.groups.length === 0 || filters.groups.includes(tags.group)) &&
		(filters.language === 'all' || filters.language === tags.language) &&
		(filters.series === 'all' || filters.series === tags.series)
	);
}

export function isFiltered(filters: Filters): boolean {
	return filters.groups.length > 0 || filters.language !== 'all' || filters.series !== 'all';
}

/** Reads `?group=published,quality&language=ja&series=rasetugari`; unknown values are dropped. */
export function readFilters(params: URLSearchParams): Filters {
	const language = params.get('language') ?? '';
	const series = params.get('series') ?? '';
	return {
		groups: (params.get('group') ?? '').split(',').filter(isGroup),
		language: isLanguage(language) ? language : 'all',
		series: isSeries(series) ? series : 'all'
	};
}

export function writeFilters(filters: Filters): URLSearchParams {
	const params = new URLSearchParams();
	if (filters.groups.length > 0) params.set('group', filters.groups.join(','));
	if (filters.language !== 'all') params.set('language', filters.language);
	if (filters.series !== 'all') params.set('series', filters.series);
	return params;
}

/** The attributes a figure carries so the filter bar can find it and read its tags. */
export function tagAttributes(tags: Tags): Record<string, string> {
	return {
		'data-filter-item': '',
		'data-group': tags.group,
		'data-language': tags.language,
		'data-series': tags.series
	};
}

export function readTags(element: HTMLElement): Tags {
	const { group = '', language = '', series = '' } = element.dataset;
	if (!isGroup(group) || !isLanguage(language) || !isSeries(series)) {
		throw new Error(`Playground figure has unknown tags: ${group} ${language} ${series}`);
	}
	return { group, language, series };
}

/** The language of the playground figure that shows `image`. */
export function languageOf(image: HTMLImageElement): Language {
	const figure = image.closest<HTMLElement>('[data-filter-item]');
	if (!figure) throw new Error(`The image ${image.currentSrc} is not in a playground figure.`);
	return readTags(figure).language;
}
