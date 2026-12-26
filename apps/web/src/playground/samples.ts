import reference from './openmantra-text.json';

export const LANGUAGES = { ja: 'Japanese', ko: 'Korean', zh: 'Chinese' } as const;

export type Language = keyof typeof LANGUAGES;

const OPEN_MANTRA_WIDTHS = {
	tojime_no_siora: 830,
	balloon_dream: 830,
	tencho_isoro: 824,
	boureisougi: 828,
	rasetugari: 830
};

type Book = keyof typeof OPEN_MANTRA_WIDTHS;

export const SERIES = {
	tojime_no_siora: 'Tojime no Siora',
	balloon_dream: 'Balloon Dream',
	tencho_isoro: 'Tencho Isoro',
	boureisougi: 'Boureisougi',
	rasetugari: 'Rasetugari',
	'one-piece': 'One Piece',
	dandadan: 'Dandadan',
	'golden-wind': 'JoJo’s Bizarre Adventure',
	'death-note': 'Death Note',
	'dragon-ball': 'Dragon Ball',
	'witch-hat-atelier': 'Witch Hat Atelier',
	'solo-leveling': 'Solo Leveling',
	berserk: 'Berserk',
	'one-punch-man': 'One Punch Man',
	ppc: 'PPC privacy manga',
	peppercarrot: 'Pepper&Carrot'
} as const;

export type Series = keyof typeof SERIES;

export interface ReferenceLine {
	readonly ja: string;
	readonly en: string;
}

export interface Sample {
	readonly id: string;
	readonly src: string;
	readonly title: string;
	readonly width: number;
	readonly height: number;
	readonly notes: readonly string[];
	readonly series: Series;
	readonly language: Language;
	readonly credit:
		| keyof typeof CREDITS
		| { readonly name: string; readonly source: string; readonly license: string };
	/** Lines a reader of the page should get, from the dataset's own annotation. */
	readonly reference: readonly ReferenceLine[];
}

type ReferenceKey = keyof typeof reference;

function lines(...pages: ReferenceKey[]): ReferenceLine[] {
	return pages.flatMap((page) => reference[page].map(({ ja, en }) => ({ ja, en })));
}

function openMantra(book: Book, page: string): Sample {
	const key = `${book}/${page}`;
	if (!(key in reference)) throw new Error(`No reference text for ${key}`);
	return {
		id: `openmantra-${book}-${page}`,
		src: `/samples/ja/openmantra-${book}-${page}.jpg`,
		title: `${SERIES[book]}, p. ${Number(page)}`,
		width: OPEN_MANTRA_WIDTHS[book],
		height: 1170,
		notes: ['JPEG as published'],
		series: book,
		language: 'ja',
		credit: 'openmantra',
		reference: lines(key as ReferenceKey)
	};
}

export const PREVIEWS = [
	{
		id: 'marineford-color',
		title: 'One Piece · Marineford in color',
		width: 1080,
		height: 1706,
		color: true,
		series: 'one-piece',
		source: 'https://booklive.jp/product/index/title_id/176155/vol_no/057',
		by: 'Eiichiro Oda'
	},
	{
		id: 'dandadan',
		title: 'Dandadan · Chapter 1',
		width: 548,
		height: 798,
		color: false,
		series: 'dandadan',
		source: 'https://shonenjumpplus.com/episode/3269632237310729754',
		by: 'Yukinobu Tatsu'
	},
	{
		id: 'golden-wind',
		title: 'JoJo’s Bizarre Adventure · Golden Wind',
		width: 1080,
		height: 1662,
		color: true,
		series: 'golden-wind',
		source: 'https://booklive.jp/product/index/title_id/224642/vol_no/001',
		by: 'Hirohiko Araki'
	},
	{
		id: 'marineford',
		title: 'One Piece · Marineford in black and white',
		width: 1080,
		height: 1706,
		color: false,
		series: 'one-piece',
		source: 'https://booklive.jp/product/index/title_id/185407/vol_no/057',
		by: 'Eiichiro Oda'
	},
	{
		id: 'death-note',
		title: 'Death Note',
		width: 1080,
		height: 1706,
		color: false,
		series: 'death-note',
		source: 'https://booklive.jp/product/index/title_id/187101/vol_no/001',
		by: 'Tsugumi Ohba and Takeshi Obata'
	},
	{
		id: 'dragon-ball',
		title: 'Dragon Ball · Frieza',
		width: 1080,
		height: 1662,
		color: true,
		series: 'dragon-ball',
		source: 'https://booklive.jp/product/index/title_id/204701/vol_no/001',
		by: 'Akira Toriyama'
	},
	{
		id: 'witch-hat-atelier',
		title: 'Witch Hat Atelier',
		width: 1080,
		height: 1536,
		color: false,
		series: 'witch-hat-atelier',
		source: 'https://booklive.jp/product/index/title_id/60005661/vol_no/001',
		by: 'Kamome Shirahama'
	},
	{
		id: 'solo-leveling',
		title: 'Solo Leveling · Japanese edition',
		width: 1080,
		height: 1520,
		color: true,
		series: 'solo-leveling',
		source: 'https://booklive.jp/product/index/title_id/730112/vol_no/001',
		by: 'DUBU (REDICE STUDIO) and Chugong'
	},
	{
		id: 'berserk',
		title: 'Berserk',
		width: 1080,
		height: 1536,
		color: false,
		series: 'berserk',
		source: 'https://booklive.jp/product/index/title_id/181526/vol_no/001',
		by: 'Kentaro Miura'
	},
	{
		id: 'one-punch-man',
		title: 'One Punch Man',
		width: 1080,
		height: 1706,
		color: false,
		series: 'one-punch-man',
		source: 'https://booklive.jp/product/index/title_id/377003/vol_no/001',
		by: 'ONE and Yusuke Murata'
	}
] as const;

export const PUBLISHED: readonly Sample[] = [
	openMantra('tojime_no_siora', '004'),
	openMantra('tojime_no_siora', '007'),
	openMantra('balloon_dream', '009'),
	openMantra('balloon_dream', '014'),
	openMantra('tencho_isoro', '011'),
	openMantra('tencho_isoro', '031'),
	openMantra('boureisougi', '011'),
	openMantra('boureisougi', '017'),
	openMantra('rasetugari', '012'),
	openMantra('rasetugari', '044')
];

function chapter(book: Book, pages: readonly string[]): { series: Book; pages: readonly Sample[] } {
	return { series: book, pages: pages.map((page) => openMantra(book, page)) };
}

/** More black-and-white pages, four per series, to see how Yomi does across a chapter. */
export const CHAPTERS: readonly { series: Book; pages: readonly Sample[] }[] = [
	chapter('tojime_no_siora', ['006', '012', '019', '023']),
	chapter('balloon_dream', ['008', '013', '027', '035']),
	chapter('tencho_isoro', ['002', '021', '029', '039']),
	chapter('boureisougi', ['004', '015', '018', '026']),
	chapter('rasetugari', ['026', '039', '045', '050'])
];

export const DEGRADED: readonly Sample[] = [
	{
		id: 'variant-balloon_dream-007-half',
		src: '/samples/ja/variant-balloon_dream-007-half.jpg',
		title: 'Balloon Dream, p. 7 at half size',
		width: 415,
		height: 585,
		notes: ['Low resolution', 'Tiny furigana'],
		series: 'balloon_dream',
		language: 'ja',
		credit: 'openmantra',
		reference: lines('balloon_dream/007')
	},
	{
		id: 'variant-tencho_isoro-020-q12',
		src: '/samples/ja/variant-tencho_isoro-020-q12.jpg',
		title: 'Tencho Isoro, p. 20 at JPEG quality 12',
		width: 824,
		height: 1170,
		notes: ['Heavy compression', 'Blocky bubble fills'],
		series: 'tencho_isoro',
		language: 'ja',
		credit: 'openmantra',
		reference: lines('tencho_isoro/020')
	},
	{
		id: 'variant-rasetugari-016-scan',
		src: '/samples/ja/variant-rasetugari-016-scan.jpg',
		title: 'Rasetugari, p. 16 as a noisy scan',
		width: 848,
		height: 1184,
		notes: ['Grayscale', 'Gaussian noise', 'Rotated 0.8°'],
		series: 'rasetugari',
		language: 'ja',
		credit: 'openmantra',
		reference: lines('rasetugari/016')
	},
	{
		id: 'variant-boureisougi-030-2x',
		src: '/samples/ja/variant-boureisougi-030-2x.jpg',
		title: 'Boureisougi, p. 30 upscaled 2×',
		width: 1656,
		height: 2340,
		notes: ['High resolution', 'Displayed downscaled'],
		series: 'boureisougi',
		language: 'ja',
		credit: 'openmantra',
		reference: lines('boureisougi/030')
	},
	{
		id: 'variant-tojime_no_siora-009-011-strip',
		src: '/samples/ja/variant-tojime_no_siora-009-011-strip.jpg',
		title: 'Tojime no Siora, pp. 9–11 as one strip',
		width: 830,
		height: 3510,
		notes: ['Webtoon-style strip', 'Detected in tiles'],
		series: 'tojime_no_siora',
		language: 'ja',
		credit: 'openmantra',
		reference: lines('tojime_no_siora/009', 'tojime_no_siora/010', 'tojime_no_siora/011')
	}
];

function privacyManga(issue: number, topic: string, notes: readonly string[]): Sample {
	const id = `ppc-literacy${String(issue).padStart(2, '0')}`;
	return {
		id,
		src: `/samples/ja/${id}.jpg`,
		title: `${SERIES.ppc}: ${topic}`,
		width: 1060,
		height: 1776,
		notes,
		series: 'ppc',
		language: 'ja',
		credit: 'ppc',
		reference: []
	};
}

/** Full-color educational manga: ten small panels of vertical text in two columns. */
export const COLOR: readonly Sample[] = [
	privacyManga(1, 'App downloads', ['Full color', 'Ten small panels']),
	privacyManga(2, 'Posting on social media', ['Full color', 'Bold shout']),
	privacyManga(3, 'SMS and direct messages', ['Full color', 'Text on phone screens']),
	privacyManga(4, 'Online games', ['Full color', 'Furigana', 'Chat windows']),
	privacyManga(5, 'Location apps', ['Full color', 'Furigana'])
];

interface PepperCarrotPage {
	readonly episode: number;
	readonly page: number;
	readonly language: Language;
	readonly notes: readonly string[];
	readonly reference?: readonly ReferenceLine[];
}

/** A page as Pepper&Carrot publishes it in its 1200 px wide `low-res` folder. */
function pepperCarrot({
	episode,
	page,
	language,
	notes,
	reference = []
}: PepperCarrotPage): Sample {
	const name = `e${String(episode).padStart(2, '0')}p${String(page).padStart(2, '0')}`;
	const id = language === 'ja' ? `peppercarrot-${name}-1200` : `peppercarrot-${name}-${language}`;
	return {
		id,
		src: `/samples/${language === 'ja' ? 'ja' : 'other'}/${id}.jpg`,
		title: `Pepper&Carrot, episode ${episode}, p. ${page}${language === 'ja' ? '' : ` in ${LANGUAGES[language]}`}`,
		width: 1200,
		height: 1660,
		notes,
		series: 'peppercarrot',
		language,
		credit: 'peppercarrot',
		reference
	};
}

/** Japanese from the page; English from the official English edition of the same page. */
const PEPPER_CARROT_E01P02: readonly ReferenceLine[] = [
	{ ja: 'うん…カンペキ', en: 'ha... perfect.' },
	{ ja: 'ダメ！そんなことしちゃだめなんだから', en: "NO! Don't even think about it." }
];

export const FEATURED: readonly Sample[] = [
	pepperCarrot({ episode: 6, page: 4, language: 'ja', notes: ['Contestants', 'Crowd lettering'] }),
	pepperCarrot({ episode: 6, page: 5, language: 'ja', notes: ['Magic effects', 'Applause'] }),
	pepperCarrot({ episode: 6, page: 3, language: 'ja', notes: ['Landscape', 'Signs'] })
];

export const HORIZONTAL: readonly Sample[] = [
	pepperCarrot({
		episode: 1,
		page: 1,
		language: 'ja',
		notes: ['Horizontal text', 'Painted backgrounds']
	}),
	pepperCarrot({
		episode: 1,
		page: 2,
		language: 'ja',
		notes: ['Horizontal text', 'Tinted bubbles', 'Sound effect'],
		reference: PEPPER_CARROT_E01P02
	}),
	pepperCarrot({
		episode: 2,
		page: 1,
		language: 'ja',
		notes: ['Vertical sound effect', 'No bubbles']
	}),
	pepperCarrot({
		episode: 3,
		page: 1,
		language: 'ja',
		notes: ['Caption box', 'Footnote', 'Three panels']
	}),
	pepperCarrot({
		episode: 4,
		page: 1,
		language: 'ja',
		notes: ['Caption box', 'Shout outside a bubble']
	}),
	{
		id: 'peppercarrot-e01p02-2481',
		src: '/samples/ja/peppercarrot-e01p02-2481.jpg',
		title: 'Pepper&Carrot, episode 1, p. 2, print size',
		width: 2481,
		height: 3503,
		notes: ['2481 px wide', 'Same page as above'],
		series: 'peppercarrot',
		language: 'ja',
		credit: 'peppercarrot',
		reference: PEPPER_CARROT_E01P02
	}
];

const SIMPLIFIED_CHINESE = ['Simplified Chinese', 'Not supported yet'];

export const OTHER_LANGUAGES: readonly Sample[] = [
	pepperCarrot({ episode: 1, page: 2, language: 'ko', notes: ['Korean', 'Not supported yet'] }),
	pepperCarrot({ episode: 1, page: 1, language: 'zh', notes: SIMPLIFIED_CHINESE }),
	pepperCarrot({ episode: 1, page: 2, language: 'zh', notes: SIMPLIFIED_CHINESE }),
	pepperCarrot({ episode: 2, page: 1, language: 'zh', notes: SIMPLIFIED_CHINESE }),
	pepperCarrot({ episode: 3, page: 1, language: 'zh', notes: SIMPLIFIED_CHINESE }),
	pepperCarrot({ episode: 4, page: 1, language: 'zh', notes: SIMPLIFIED_CHINESE })
];

export const CREDITS = {
	openmantra: {
		name: 'OpenMantra',
		by: 'Mantra Inc. and the original authors',
		license: 'CC BY-NC 4.0',
		licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
		source: 'https://github.com/mantra-inc/open-mantra-dataset'
	},
	ppc: {
		name: 'Manga de manabu kojin jōhō hogo-hō',
		by: 'the Personal Information Protection Commission of Japan',
		license: 'PDL 1.0',
		licenseUrl: 'https://www.digital.go.jp/resources/open_data/public_data_license_v1.0',
		source: 'https://www.ppc.go.jp/news/anime_personalinfo/top'
	},
	peppercarrot: {
		name: 'Pepper&Carrot',
		by: 'David Revoy and the Pepper&Carrot translators',
		license: 'CC BY 4.0',
		licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
		source: 'https://www.peppercarrot.com/'
	}
} as const;
