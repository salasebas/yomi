// Register before Mode Watcher applies storage events and changes the view to be captured.
import '@yomi/svelte-ui/mode-toggle/storage-events';
import { mount } from 'svelte';
import { OffscreenDownloads } from '@/lib/model-downloads.svelte';
import { siteOf } from '@/lib/settings';
import { SettingsState } from '@/lib/settings-state.svelte';
import App from './App.svelte';
import '@/lib/styles.css';

const downloads = new OffscreenDownloads();
const [settings, [tab]] = await Promise.all([
	SettingsState.load(),
	browser.tabs.query({ active: true, currentWindow: true })
]);

const site = siteOf(tab?.url);
mount(App, {
	target: document.body,
	props: {
		settings,
		downloads,
		site,
		tab:
			site !== undefined && tab?.id !== undefined && tab.url
				? { id: tab.id, url: tab.url }
				: undefined
	}
});
