import type { SourceLanguage } from '@yomi/engine';

export interface ReadingAccuracy {
	readonly language: SourceLanguage;
	/** Characters in the reference text of the playground's pages in this language. */
	readonly characters: number;
	/** Characters added, dropped or changed to turn what Yomi read into the reference. */
	readonly edits: number;
}

/** The last run of `bun run test:ocr-quality`, best first. */
export const READING_ACCURACY: readonly ReadingAccuracy[] = [
	{ language: 'ja', characters: 4722, edits: 119 },
	{ language: 'zh', characters: 1064, edits: 100 },
	{ language: 'ko', characters: 622, edits: 116 }
];
