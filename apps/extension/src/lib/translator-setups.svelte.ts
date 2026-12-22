import {
	detectExecutionProvider,
	findLocalModel,
	LANGUAGE_NAMES,
	missingApiSetting,
	type ApiConnection
} from '@yomi/engine';
import { ChromePack, formatBytes, ModelStatus, percent, type ModelDownloads } from '@yomi/reader';
import type { TranslatorKind } from '@yomi/reader/job';
import { watchApiConnection } from './api-connection';
import type { Settings } from './settings';

export const TRANSLATOR_DESCRIPTIONS: Record<TranslatorKind, string> = {
	chrome: 'Built into Chrome. Translates each bubble on its own.',
	nano: 'Reads the page and up to two earlier ones. Falls back to Chrome’s translator.',
	local: 'Runs on your GPU and reads the whole page, so names and tone stay consistent.',
	api: 'A model of your choice, through your own key. Reads the whole page, so names and tone stay consistent.'
};

/** Where a translator or a model is on its way to being usable. */
export type Setup =
	| { readonly kind: 'checking' }
	| { readonly kind: 'ready' }
	| { readonly kind: 'unavailable'; readonly note: string }
	/** The reader has to type it in Settings. */
	| { readonly kind: 'incomplete'; readonly missing: 'API key' | 'server address' | 'model' }
	| {
			readonly kind: 'needed';
			readonly action: 'Download' | 'Resume' | 'Show progress';
			/** The action and what it is for. */
			readonly label: string;
			readonly note: string;
			readonly start: () => void;
	  }
	| {
			readonly kind: 'running';
			readonly name: string;
			/** `undefined` while the total is unknown or the files are being set up. */
			readonly percent: number | undefined;
			readonly cancel: () => void;
	  };

export function modelSetup(status: ModelStatus, name: string): Setup {
	const { state, size } = status;
	switch (state.kind) {
		case 'checking':
			return { kind: 'checking' };
		case 'downloaded':
			return { kind: 'ready' };
		case 'downloading':
			return {
				kind: 'running',
				name,
				percent: percent(state.loaded, size),
				cancel: () => status.stop()
			};
		case 'paused':
			return {
				kind: 'needed',
				action: 'Resume',
				label: `Resume ${name} download`,
				note: `${formatBytes(state.loaded)} of ${formatBytes(size)} downloaded.`,
				start: () => void status.download()
			};
		case 'missing':
			return {
				kind: 'needed',
				action: 'Download',
				label: `Download ${name}`,
				note: `${formatBytes(size)}, once. Then it works offline.`,
				start: () => void status.download()
			};
	}
}

function packSetup(pack: ChromePack, name: string, needed: string, unavailable: string): Setup {
	if (pack.requested) {
		const { progress } = pack;
		return {
			kind: 'running',
			name,
			percent:
				progress && progress.loaded < progress.total
					? percent(progress.loaded, progress.total)
					: undefined,
			cancel: () => pack.cancel()
		};
	}
	const start = () => void pack.download();
	switch (pack.availability) {
		case undefined:
			return { kind: 'checking' };
		case 'available':
			return { kind: 'ready' };
		case 'downloading':
			return {
				kind: 'needed',
				action: 'Show progress',
				label: `Show ${name} progress`,
				note: 'Chrome is downloading it.',
				start
			};
		case 'downloadable':
			return { kind: 'needed', action: 'Download', label: `Download ${name}`, note: needed, start };
		case 'unavailable':
		case 'unsupported':
			return { kind: 'unavailable', note: unavailable };
	}
}

/** What each translator still needs. Create it while a component initializes. */
export class TranslatorSetups {
	private webGpu = $state<boolean>();
	private connection = $state.raw<ApiConnection>();
	private readonly target = $derived.by(() => this.settings().targetLanguage);
	private readonly localModel = $derived.by(() => {
		const id = this.settings().localModel;
		const model = findLocalModel(id);
		if (!model) throw new Error(`Yomi has no local model "${id}"`);
		return model;
	});
	private readonly language: ChromePack;
	private readonly nano: ChromePack;
	private readonly local: ModelStatus;

	constructor(
		private readonly settings: () => Settings,
		downloads: () => ModelDownloads
	) {
		const target = () => this.target;
		this.language = new ChromePack(() => 'language', target);
		this.nano = new ChromePack(() => 'nano', target);
		this.local = new ModelStatus(() => this.localModel, downloads);
		void detectExecutionProvider().then((provider) => (this.webGpu = provider === 'webgpu'));
		$effect(() => watchApiConnection((connection) => (this.connection = connection)));
	}

	/** Chrome ties its downloads to the target language, so it stays put until they end. */
	get languageLocked(): boolean {
		return this.language.requested || this.nano.requested;
	}

	of(translator: TranslatorKind): Setup {
		switch (translator) {
			case 'chrome': {
				const language = LANGUAGE_NAMES[this.target];
				return packSetup(
					this.language,
					`${language} pack`,
					'Chrome needs it once to translate. Then it works offline.',
					this.language.availability === 'unsupported'
						? 'This browser has no built-in translator.'
						: `Chrome can’t translate Japanese to ${language} on this device.`
				);
			}
			case 'nano':
				return packSetup(
					this.nano,
					'Gemini Nano',
					'Several GB, once. Then it works offline.',
					'Not available in this browser.'
				);
			case 'local':
				if (this.webGpu === undefined) return { kind: 'checking' };
				return this.webGpu
					? modelSetup(this.local, this.localModel.name)
					: { kind: 'unavailable', note: 'This device has no WebGPU.' };
			case 'api': {
				if (!this.connection) return { kind: 'checking' };
				const missing = missingApiSetting(this.connection);
				return missing ? { kind: 'incomplete', missing } : { kind: 'ready' };
			}
		}
	}

	error(translator: TranslatorKind): string | undefined {
		switch (translator) {
			case 'chrome':
				return this.language.error;
			case 'nano':
				return this.nano.error;
			case 'local':
				return this.local.error;
			case 'api':
				return undefined;
		}
	}
}
