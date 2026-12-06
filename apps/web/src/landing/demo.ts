import run from './demo-run.json';

export type DemoLanguage = 'en' | 'es';

export const DEMO_LANGUAGES: Record<DemoLanguage, string> = { en: 'English', es: 'Spanish' };

/** A rectangle in image pixels; `x2` and `y2` are exclusive. */
export interface DemoBox {
	readonly x1: number;
	readonly y1: number;
	readonly x2: number;
	readonly y2: number;
}

export interface DemoRegion {
	readonly texts: readonly DemoBox[];
	readonly source: string;
	readonly translation: Readonly<Record<DemoLanguage, string>>;
}

/** One page translated by Yomi's engine, with the output of each stage, unchanged. */
export interface DemoRun {
	readonly title: string;
	readonly credit: {
		readonly name: string;
		readonly by: string;
		readonly license: string;
		readonly licenseUrl: string;
		readonly source: string;
	};
	readonly width: number;
	readonly height: number;
	readonly original: string;
	readonly cleaned: string;
	readonly translated: Readonly<Record<DemoLanguage, string>>;
	/** Median seconds of five runs from the image to the translated page, models already loaded. */
	readonly seconds: Readonly<Record<DemoLanguage, number>>;
	readonly regions: readonly DemoRegion[];
}

export const DEMO: DemoRun = run;
