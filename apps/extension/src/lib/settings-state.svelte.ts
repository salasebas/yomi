import { loadSettings, saveSettings, watchSettings, type Settings } from './settings';

/** Settings for an extension page, kept in sync with changes from other pages and tabs. */
export class SettingsState {
	private confirmed: Settings;
	private readonly pending: Partial<Pick<Settings, 'readingLayout' | 'readingDirection'>>[] = [];
	private saved = Promise.resolve();
	current: Settings;

	private constructor(initial: Settings) {
		this.confirmed = initial;
		this.current = $state(initial);
		watchSettings((settings) => {
			this.confirmed = settings;
			this.refresh();
		});
	}

	private refresh() {
		this.current = Object.assign({}, this.confirmed, ...this.pending);
	}

	static async load(): Promise<SettingsState> {
		return new SettingsState(await loadSettings());
	}

	async update(changes: Partial<Settings>): Promise<void> {
		const { readingLayout, readingDirection } = changes;
		this.pending.push({
			...(readingLayout && { readingLayout }),
			...(readingDirection && { readingDirection })
		});
		this.refresh();
		const write = this.saved.then(async () => {
			try {
				this.confirmed = await saveSettings(changes);
			} finally {
				this.pending.shift();
				this.refresh();
			}
		});
		this.saved = write.catch(() => {});
		await write;
	}
}
