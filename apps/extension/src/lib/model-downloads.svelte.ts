import type { DownloadProgress } from '@yomi/engine';
import type { ModelDownloads } from '@yomi/reader';
import { SvelteMap } from 'svelte/reactivity';
import type { Browser } from 'wxt/browser';
import { ensureOffscreen, MODELS_PORT, type ModelsRequest, type ModelsResponse } from './messages';

type Port = Browser.runtime.Port;

/**
 * Model downloads as the offscreen document runs them. They keep going when this page closes,
 * and a page that opens mid-download picks up where each one is.
 */
export class OffscreenDownloads implements ModelDownloads {
	readonly #progress = new SvelteMap<string, DownloadProgress>();
	readonly #errors = new SvelteMap<string, string>();
	#port: Promise<Port> | undefined;

	constructor() {
		this.#connected().catch((error: unknown) =>
			console.error('Yomi could not reach its offscreen document', error)
		);
	}

	progress(modelId: string): DownloadProgress | undefined {
		return this.#progress.get(modelId);
	}

	error(modelId: string): string | undefined {
		return this.#errors.get(modelId);
	}

	async download(modelId: string, from: DownloadProgress): Promise<void> {
		this.#errors.delete(modelId);
		this.#progress.set(modelId, from);
		await this.#send({ kind: 'download', modelId });
	}

	stop(modelId: string): void {
		void this.#send({ kind: 'stop', modelId });
	}

	async #send(request: ModelsRequest): Promise<void> {
		const { modelId } = request;
		try {
			(await this.#connected()).postMessage(request);
		} catch (cause) {
			this.#progress.delete(modelId);
			this.#errors.set(modelId, cause instanceof Error ? cause.message : String(cause));
		}
	}

	#connected(): Promise<Port> {
		if (!this.#port) {
			const port = this.#connect();
			port.catch(() => {
				if (this.#port === port) this.#port = undefined;
			});
			this.#port = port;
		}
		return this.#port;
	}

	async #connect(): Promise<Port> {
		await ensureOffscreen();
		const port = browser.runtime.connect({ name: MODELS_PORT });
		port.onMessage.addListener((message: ModelsResponse) => this.#receive(message));
		port.onDisconnect.addListener(() => {
			this.#port = undefined;
			for (const modelId of this.#progress.keys()) {
				this.#errors.set(modelId, 'Yomi restarted during the download. Resume it.');
			}
			this.#progress.clear();
		});
		return port;
	}

	#receive(message: ModelsResponse): void {
		switch (message.kind) {
			case 'snapshot':
				for (const { modelId, progress } of message.downloads)
					this.#progress.set(modelId, progress);
				return;
			case 'progress':
				this.#errors.delete(message.modelId);
				this.#progress.set(message.modelId, message.progress);
				return;
			case 'stopped':
			case 'done':
				this.#progress.delete(message.modelId);
				return;
			case 'failed':
				this.#progress.delete(message.modelId);
				this.#errors.set(message.modelId, message.message);
				return;
			default: {
				const _exhaustive: never = message;
				return _exhaustive;
			}
		}
	}
}
