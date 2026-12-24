import { percent } from './format';
import type { JobErrorCode, JobProgress } from './job';

export function workingLabel(progress: JobProgress): string {
	return progress.kind === 'stage' ? 'Translating' : progressLabel(progress);
}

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
		code === 'nano-setup' ||
		code === 'local-model-missing' ||
		code === 'webgpu-required' ||
		code === 'api-translator-setup'
	);
}
