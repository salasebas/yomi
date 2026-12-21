// Register before Mode Watcher applies storage events and changes the view to be captured.
import '@yomi/svelte-ui/mode-toggle/storage-events';
import { mount } from 'svelte';
import { OffscreenDownloads } from '@/lib/model-downloads.svelte';
import { siteOf } from '@/lib/settings';
import { SettingsState } from '@/lib/settings-state.svelte';
import App from './App.svelte';
import '@/lib/styles.css';

const downloads = new OffscreenDownloads();
const [settings, [tab], commands] = await Promise.all([
	SettingsState.load(),
	browser.tabs.query({ active: true, currentWindow: true }),
	browser.commands.getAll()
]);
const site = siteOf(tab?.url);

mount(App, {
	target: document.body,
	props: {
		settings,
		downloads,
		tab: site && tab?.id !== undefined ? { id: tab.id, site } : undefined,
		shortcut: commands.find((command) => command.name === 'select-area')?.shortcut || undefined
	}
});
