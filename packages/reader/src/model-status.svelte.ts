import { deleteModel, downloadedBytes, modelSize, type ModelDefinition } from '@yomi/engine';
import type { ModelDownloads } from './downloads';

export type ModelState =
	| { readonly kind: 'checking' }
	| { readonly kind: 'missing' }
	| { readonly kind: 'paused'; readonly loaded: number }
	| { readonly kind: 'downloading'; readonly loaded: number }
	| { readonly kind: 'downloaded' };

let deletions = $state(0);

/**
 * How much of a model this device holds. Create it while a component initializes; it counts the
 * stored files again whenever a download ends, a model is deleted or `model` changes.
 */
export class ModelStatus {
	private stored = $state<number | undefined>();

	constructor(
		private readonly model: () => ModelDefinition,
		private readonly downloads: () => ModelDownloads
	) {
		$effect(() => {
			void deletions;
			if (!downloads().progress(model().id)) void this.count();
		});
	}

	get size(): number {
		return modelSize(this.model());
	}

	get error(): string | undefined {
		return this.downloads().error(this.model().id);
	}

	get state(): ModelState {
		const progress = this.downloads().progress(this.model().id);
		if (progress) return { kind: 'downloading', loaded: progress.loaded };
		if (this.stored === undefined) return { kind: 'checking' };
		if (this.stored >= this.size) return { kind: 'downloaded' };
		return this.stored > 0 ? { kind: 'paused', loaded: this.stored } : { kind: 'missing' };
	}

	private async count(): Promise<void> {
		const counted = this.model();
		const bytes = await downloadedBytes(counted);
		if (counted === this.model()) this.stored = bytes;
	}

	download(): Promise<void> {
		return this.downloads().download(this.model().id, {
			loaded: this.stored ?? 0,
			total: this.size
		});
	}

	async delete(): Promise<void> {
		await deleteModel(this.model());
		deletions += 1;
	}

	stop(): void {
		this.downloads().stop(this.model().id);
	}
}
