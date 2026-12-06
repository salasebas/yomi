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
	ppc: 'PPC privacy manga',
	peppercarrot: 'Pepper&Carrot'
} as const satisfies Record<Book | 'ppc' | 'peppercarrot', string>;

export type Series = keyof typeof SERIES;

export interface ReferenceLine {
	/** The text as the page writes it. */
	readonly source: string;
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
	readonly credit: keyof typeof CREDITS;
	/** Lines a reader of the page should get, from the dataset's own annotation. */
	readonly reference: readonly ReferenceLine[];
}

type ReferenceKey = keyof typeof reference;

function lines(...pages: ReferenceKey[]): ReferenceLine[] {
	return pages.flatMap((page) => reference[page].map(({ ja, en }) => ({ source: ja, en })));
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

/**
 * The speech and captions of each edition as Pepper&Carrot's source files write them, and the
 * official English edition of the same page. Hand-drawn sound effects are left out.
 */
const PEPPER_CARROT_E01P02: readonly ReferenceLine[] = [
	{ source: 'うん…カンペキ', en: 'ha... perfect.' },
	{ source: 'ダメ！そんなことしちゃだめなんだから', en: "NO! Don't even think about it." }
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

export const OTHER_LANGUAGES: readonly Sample[] = [
	pepperCarrot({
		episode: 1,
		page: 2,
		language: 'ko',
		notes: ['Korean', 'Two-line bubbles'],
		reference: [
			{ source: '하... 완벽해', en: 'ha... perfect.' },
			{ source: '안 돼! 꿈도 꾸지 마!', en: "NO! Don't even think about it." }
		]
	}),
	pepperCarrot({
		episode: 1,
		page: 1,
		language: 'ko',
		notes: ['Korean', 'Sound effects'],
		reference: [
			{ source: '... 그리고 마지막으로!', en: '...and the last touch.' },
			{ source: '음... 아무래도 좀 약한가 보네.', en: '...mmm probably not strong enough.' }
		]
	}),
	pepperCarrot({
		episode: 3,
		page: 1,
		language: 'ko',
		notes: ['Korean', 'Caption box', 'Footnote'],
		reference: [
			{ source: '코모나 시 장날', en: 'Komona City; Market day' },
			{
				source: '안녕하세요, 호박별 8개 좀 주실래요?',
				en: 'Good morning Sir, I would like eight pumpkinstars, please.'
			},
			{ source: '여기 있어요, 60콤*입니다.', en: "Here you are, that's 60Ko.*" },
			{ source: '...이런', en: '...Oh dear.' },
			{ source: '* 콤 = 코모나의 화폐 단위', en: '* Ko = the Komona currency unit' }
		]
	}),
	pepperCarrot({
		episode: 4,
		page: 1,
		language: 'ko',
		notes: ['Korean', 'Caption', 'Shout outside a bubble'],
		reference: [
			{
				source: '포션 대회 전날 밤 오전 2월',
				en: 'The night before the Potion challenge, 2:00 AM'
			},
			{
				source: '드디어 ... 이 포션이면, 사프란도, 아니 아무도 나를 이길 수 없어!',
				en: 'Finally... With this potion, no one, not even Saffron, can match my skill!'
			},
			{
				source: '이제 누구한테 실험을 해봐야 하는데 ...',
				en: 'I do need to test it on someone...'
			},
			{ source: '다아아앙~ ~그으으은아아아아!!!', en: 'CAAAAAAAA~~AAARROT!!!' }
		]
	}),
	pepperCarrot({
		episode: 1,
		page: 1,
		language: 'zh',
		notes: ['Simplified Chinese', 'Sound effects'],
		reference: [
			{ source: '…最后一项配料', en: '...and the last touch.' },
			{ source: '嗯……估计是用量不足', en: '...mmm probably not strong enough.' }
		]
	}),
	pepperCarrot({
		episode: 1,
		page: 2,
		language: 'zh',
		notes: ['Simplified Chinese', 'Tinted bubbles'],
		reference: [
			{ source: '哈…成功了！', en: 'ha... perfect.' },
			{ source: '不行！想都别想！', en: "NO! Don't even think about it." }
		]
	}),
	pepperCarrot({
		episode: 2,
		page: 1,
		language: 'zh',
		notes: ['Simplified Chinese', 'Sound effects only']
	}),
	pepperCarrot({
		episode: 3,
		page: 1,
		language: 'zh',
		notes: ['Simplified Chinese', 'Caption box', 'Footnote'],
		reference: [
			{ source: '科魔那市中心集市上', en: 'Komona City; Market day' },
			{
				source: '老板您好，请帮我拿八个星葫芦！',
				en: 'Good morning Sir, I would like eight pumpkinstars, please.'
			},
			{ source: '好嘞，一共60珂*。', en: "Here you are, that's 60Ko.*" },
			{ source: '糟糕……', en: '...Oh dear.' },
			{ source: '*珂 = 科魔那城市货币单位', en: '* Ko = the Komona currency unit' }
		]
	}),
	pepperCarrot({
		episode: 4,
		page: 1,
		language: 'zh',
		notes: ['Simplified Chinese', 'Caption', 'Shout outside a bubble'],
		reference: [
			{ source: '魔药大赛前夜凌晨2点……', en: 'The night before the Potion challenge, 2:00 AM' },
			{
				source: '总算做完了……有了这瓶魔药，就算是藏红花也无法与我一比高下！',
				en: 'Finally... With this potion, no one, not even Saffron, can match my skill!'
			},
			{ source: '接下来只要小试一下', en: 'I do need to test it on someone...' },
			{ source: '萝卜头～～～！', en: 'CAAAAAAAA~~AAARROT!!!' }
		]
	})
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
