import type { TargetLanguage } from '@yomi/engine';
import type { TranslatePageJob } from './job';

/** How a request treats the translation already saved for its image. */
export type SavedPageUse =
	| { readonly kind: 'read' | 'refresh' }
	/** The user agreed to discard the edits they saw, which are in this language. */
	| { readonly kind: 'discard-edits'; readonly in: TargetLanguage };

export function cacheMode(
	use: SavedPageUse,
	targetLanguage: TargetLanguage
): TranslatePageJob['cache'] {
	if (use.kind !== 'discard-edits') return use.kind;
	return use.in === targetLanguage ? 'replace' : 'refresh';
}
