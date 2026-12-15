import {
	downloadModel,
	LOCAL_MODELS,
	runningDownloads,
	stopDownload,
	watchDownloads,
	type DownloadProgress
} from '@yomi/engine';
import type { ModelDownloads } from '@yomi/reader';
import { SvelteMap } from 'svelte/reactivity';

/** Model downloads that run in this page, into the site's own storage. */
class InPageDownloads implements ModelDownloads {
	readonly #progress = new SvelteMap<string, DownloadProgress>();
	readonly #errors = new SvelteMap<string, string>();

	constructor() {
		for (const { modelId, progress } of runningDownloads()) this.#progress.set(modelId, progress);
		watchDownloads((event) => {
			switch (event.kind) {
				case 'progress':
					this.#errors.delete(event.modelId);
					this.#progress.set(event.modelId, event.progress);
					return;
				case 'stopped':
				case 'done':
					this.#progress.delete(event.modelId);
					return;
				case 'failed':
					this.#progress.delete(event.modelId);
					this.#errors.set(event.modelId, event.message);
					return;
				default: {
					const _exhaustive: never = event;
					return _exhaustive;
				}
			}
		});
	}

	progress(modelId: string): DownloadProgress | undefined {
		return this.#progress.get(modelId);
	}

	error(modelId: string): string | undefined {
		return this.#errors.get(modelId);
	}

	stop = stopDownload;

	async download(modelId: string, from: DownloadProgress): Promise<void> {
		const model = LOCAL_MODELS.find((candidate) => candidate.id === modelId);
		if (!model) {
			this.#errors.set(modelId, `Unknown model ${modelId}`);
			return;
		}
		this.#errors.delete(modelId);
		this.#progress.set(modelId, from);
		await downloadModel(model).catch((error: unknown) => {
			if (error instanceof DOMException && error.name === 'AbortError') return;
			console.error('Yomi model download failed', { modelId, error });
		});
	}
}

export const inPageDownloads = new InPageDownloads();
