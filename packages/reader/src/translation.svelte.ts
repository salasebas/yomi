import type { Box, TranslatedPage } from '@yomi/engine';
import type { JobError, JobProgress } from './job';

/** Where the translated content is drawn, in document coordinates. */
export interface Placement {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

export interface DecodedPatch {
	readonly box: Box;
	readonly bitmap: ImageBitmap;
}

export type TranslationStatus =
	| { readonly kind: 'idle' }
	| { readonly kind: 'working'; readonly jobId: string; readonly progress: JobProgress }
	| {
			readonly kind: 'done';
			readonly page: TranslatedPage;
			readonly patches: readonly DecodedPatch[];
	  }
	| { readonly kind: 'failed'; readonly error: JobError };

/** A part of the page the reader translates: an image, or an area the user selected. */
export abstract class Translation {
	placement = $state<Placement>({ left: 0, top: 0, width: 0, height: 0 });
	status = $state<TranslationStatus>({ kind: 'idle' });
	showOriginal = $state(false);

	abstract get isVisible(): boolean;

	isWorkingOn(jobId: string): boolean {
		return this.status.kind === 'working' && this.status.jobId === jobId;
	}
}
