import { loadSettings, saveSettings, watchSettings, type Settings } from './settings';

/** Settings for an extension page, kept in sync with changes from other pages and tabs. */
export class SettingsState {
	current: Settings;

	private constructor(initial: Settings) {
		this.current = $state(initial);
		watchSettings((settings) => (this.current = settings));
	}

	static async load(): Promise<SettingsState> {
		return new SettingsState(await loadSettings());
	}

	/** Shows the change at once and then saves it. */
	async update(changes: Partial<Settings>): Promise<void> {
		this.current = { ...this.current, ...changes };
		this.current = await saveSettings(changes);
	}
}
