import { percent } from './format';
import type { ChapterProgress, ChapterResult, JobErrorCode, JobProgress } from './job';

export function progressLabel(progress: JobProgress): string {
	switch (progress.kind) {
		case 'queued':
			return 'Waiting';
		case 'download':
			return `Downloading ${percent(progress.progress.loaded, progress.progress.total)}%`;
		case 'stage':
			switch (progress.stage) {
				case 'load-translator':
					return 'Loading model';
				case 'detect':
					return 'Finding text';
				case 'read':
					return 'Reading';
				case 'translate':
					return 'Translating';
				case 'repaint':
					return 'Restoring';
				default: {
					const _exhaustive: never = progress.stage;
					return _exhaustive;
				}
			}
		default: {
			const _exhaustive: never = progress;
			return _exhaustive;
		}
	}
}

/** Errors the user fixes in Yomi's settings rather than by trying again. */
export function isFixedInSettings(code: JobErrorCode): boolean {
	return (
		code === 'chrome-translator-unsupported' ||
		code === 'chrome-translator-download' ||
		code === 'local-model-missing' ||
		code === 'webgpu-required' ||
		code === 'api-translator-setup'
	);
}

export function chapterProgressLabel(progress: ChapterProgress): string {
	switch (progress.kind) {
		case 'queued':
			return 'Waiting for the current translation';
		case 'download':
			return `Downloading models ${percent(progress.progress.loaded, progress.progress.total)}%`;
		case 'read':
			return `Reading page ${progress.done + 1} of ${progress.total}`;
		case 'load-translator':
			return 'Loading the local model';
		case 'take-notes':
			return `Taking notes, part ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`;
		default: {
			const _exhaustive: never = progress;
			return _exhaustive;
		}
	}
}

/** How far the current step has come, from 0 to 1, or `undefined` for a step without a measure. */
export function chapterProgressFraction(progress: ChapterProgress): number | undefined {
	switch (progress.kind) {
		case 'download':
			return progress.progress.loaded / Math.max(1, progress.progress.total);
		case 'read':
		case 'take-notes':
			return progress.done / Math.max(1, progress.total);
		case 'queued':
		case 'load-translator':
			return undefined;
		default: {
			const _exhaustive: never = progress;
			return _exhaustive;
		}
	}
}

function pages(count: number): string {
	return count === 1 ? '1 page' : `${count} pages`;
}

export function chapterResultLabel({ pageCount, pagesRead }: ChapterResult): string {
	const read =
		pagesRead === pageCount
			? `Read ${pages(pageCount)}.`
			: `Read ${pagesRead} of ${pages(pageCount)}; the others did not load.`;
	return `${read} Translations in this chapter now use its notes.`;
}
