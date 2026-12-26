import { API_PROVIDER_NAMES, type NanoFallback } from '@yomi/engine';
import { TRANSLATOR_NAMES, type JobResult } from './job';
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

const fallbackReasons: Record<NanoFallback['reason'], string> = {
	'availability-timeout': 'Gemini Nano’s availability check timed out',
	unavailable: 'Gemini Nano was unavailable',
	timeout: 'Gemini Nano timed out',
	rejected: 'Yomi rejected Gemini Nano’s answer',
	failed: 'Gemini Nano failed'
};

export function translationLabel({
	fromCache,
	selected,
	provenance
}: Pick<JobResult, 'fromCache' | 'selected' | 'provenance'>): string {
	const source = fromCache ? 'Saved' : 'Fresh';
	const selection = 'Selected: ' + TRANSLATOR_NAMES[selected];
	if (!provenance) return source + ' translation · Unknown translator · ' + selection;
	if (provenance.actual === 'none') return source + ' · No text to translate · ' + selection;
	const name =
		provenance.actual === 'api'
			? API_PROVIDER_NAMES[provenance.provider] + ' API'
			: TRANSLATOR_NAMES[provenance.actual];
	const parts = [source + ' · ' + name + ' (' + Math.round(provenance.elapsedMs) + ' ms)'];
	if (provenance.actual === 'chrome' && provenance.fallback) {
		const { reason, elapsedMs } = provenance.fallback;
		parts.push(fallbackReasons[reason] + ' (' + Math.round(elapsedMs) + ' ms)');
	}
	if (fromCache || selected !== provenance.actual) parts.push(selection);
	return parts.join(' · ');
}
