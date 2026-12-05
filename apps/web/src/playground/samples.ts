import reference from './openmantra-text.json';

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
	readonly credit: 'openmantra' | 'peppercarrot';
	/** Lines a reader of the page should get, from the dataset's own annotation. */
	readonly reference: readonly ReferenceLine[];
}

type ReferenceKey = keyof typeof reference;

function lines(...pages: ReferenceKey[]): ReferenceLine[] {
	return pages.flatMap((page) => reference[page].map(({ ja, en }) => ({ ja, en })));
}

function openMantra(book: string, page: string, width: number, title: string): Sample {
	const key = `${book}/${page}`;
	if (!(key in reference)) throw new Error(`No reference text for ${key}`);
	return {
		id: `openmantra-${book}-${page}`,
		src: `/samples/ja/openmantra-${book}-${page}.jpg`,
		title,
		width,
		height: 1170,
		notes: ['JPEG as published'],
		credit: 'openmantra',
		reference: lines(key as ReferenceKey)
	};
}

export const PUBLISHED: readonly Sample[] = [
	openMantra('tojime_no_siora', '004', 830, 'Tojime no Siora, p. 4'),
	openMantra('tojime_no_siora', '007', 830, 'Tojime no Siora, p. 7'),
	openMantra('balloon_dream', '009', 830, 'Balloon Dream, p. 9'),
	openMantra('balloon_dream', '014', 830, 'Balloon Dream, p. 14'),
	openMantra('tencho_isoro', '011', 824, 'Tencho Isoro, p. 11'),
	openMantra('tencho_isoro', '031', 824, 'Tencho Isoro, p. 31'),
	openMantra('boureisougi', '011', 828, 'Boureisougi, p. 11'),
	openMantra('boureisougi', '017', 828, 'Boureisougi, p. 17'),
	openMantra('rasetugari', '012', 830, 'Rasetugari, p. 12'),
	openMantra('rasetugari', '044', 830, 'Rasetugari, p. 44')
];

const WIDTHS = {
	tojime_no_siora: 830,
	balloon_dream: 830,
	tencho_isoro: 824,
	boureisougi: 828,
	rasetugari: 830
};

const TITLES: Record<keyof typeof WIDTHS, string> = {
	tojime_no_siora: 'Tojime no Siora',
	balloon_dream: 'Balloon Dream',
	tencho_isoro: 'Tencho Isoro',
	boureisougi: 'Boureisougi',
	rasetugari: 'Rasetugari'
};

function morePages(book: keyof typeof WIDTHS, pages: readonly string[]): Sample[] {
	return pages.map((page) =>
		openMantra(book, page, WIDTHS[book], `${TITLES[book]}, p. ${Number(page)}`)
	);
}

/** More black-and-white pages, four per series, to see how Yomi does across a chapter. */
export const MORE_BLACK_AND_WHITE: readonly { series: string; pages: readonly Sample[] }[] = [
	{
		series: TITLES.tojime_no_siora,
		pages: morePages('tojime_no_siora', ['006', '012', '019', '023'])
	},
	{ series: TITLES.balloon_dream, pages: morePages('balloon_dream', ['008', '013', '027', '035']) },
	{ series: TITLES.tencho_isoro, pages: morePages('tencho_isoro', ['002', '021', '029', '039']) },
	{ series: TITLES.boureisougi, pages: morePages('boureisougi', ['004', '015', '018', '026']) },
	{ series: TITLES.rasetugari, pages: morePages('rasetugari', ['026', '039', '045', '050']) }
];

export const DEGRADED: readonly Sample[] = [
	{
		id: 'variant-balloon_dream-007-half',
		src: '/samples/ja/variant-balloon_dream-007-half.jpg',
		title: 'Balloon Dream, p. 7 at half size',
		width: 415,
		height: 585,
		notes: ['Low resolution', 'Tiny furigana'],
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
		credit: 'openmantra',
		reference: lines('tojime_no_siora/009', 'tojime_no_siora/010', 'tojime_no_siora/011')
	}
];

/** Japanese from the page; English from the official English edition of the same page. */
const PEPPER_CARROT_E01P02: readonly ReferenceLine[] = [
	{ ja: 'うん…カンペキ', en: 'ha... perfect.' },
	{ ja: 'ダメ！そんなことしちゃだめなんだから', en: "NO! Don't even think about it." }
];

export const HORIZONTAL: readonly Sample[] = [
	{
		id: 'peppercarrot-e01p01-1200',
		src: '/samples/ja/peppercarrot-e01p01-1200.jpg',
		title: 'Pepper&Carrot, episode 1, p. 1',
		width: 1200,
		height: 1660,
		notes: ['Horizontal text', 'Painted backgrounds'],
		credit: 'peppercarrot',
		reference: []
	},
	{
		id: 'peppercarrot-e01p02-1200',
		src: '/samples/ja/peppercarrot-e01p02-1200.jpg',
		title: 'Pepper&Carrot, episode 1, p. 2',
		width: 1200,
		height: 1660,
		notes: ['Horizontal text', 'Tinted bubbles', 'Sound effect'],
		credit: 'peppercarrot',
		reference: PEPPER_CARROT_E01P02
	},
	{
		id: 'peppercarrot-e01p02-2481',
		src: '/samples/ja/peppercarrot-e01p02-2481.jpg',
		title: 'Pepper&Carrot, episode 1, p. 2, print size',
		width: 2481,
		height: 3503,
		notes: ['2481 px wide', 'Same page as above'],
		credit: 'peppercarrot',
		reference: PEPPER_CARROT_E01P02
	}
];

export const OTHER_LANGUAGES: readonly Sample[] = [
	{
		id: 'peppercarrot-e01p02-ko',
		src: '/samples/other/peppercarrot-e01p02-ko.jpg',
		title: 'Pepper&Carrot, episode 1, p. 2 in Korean',
		width: 1200,
		height: 1660,
		notes: ['Korean', 'Not supported yet'],
		credit: 'peppercarrot',
		reference: []
	},
	{
		id: 'peppercarrot-e01p02-zh',
		src: '/samples/other/peppercarrot-e01p02-zh.jpg',
		title: 'Pepper&Carrot, episode 1, p. 2 in Chinese',
		width: 1200,
		height: 1660,
		notes: ['Simplified Chinese', 'Not supported yet'],
		credit: 'peppercarrot',
		reference: []
	}
];

export const CREDITS = {
	openmantra: {
		name: 'OpenMantra',
		by: 'Mantra Inc. and the original authors',
		license: 'CC BY-NC 4.0',
		licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
		source: 'https://github.com/mantra-inc/open-mantra-dataset'
	},
	peppercarrot: {
		name: 'Pepper&Carrot',
		by: 'David Revoy and the Pepper&Carrot translators',
		license: 'CC BY 4.0',
		licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
		source: 'https://www.peppercarrot.com/'
	}
} as const;
