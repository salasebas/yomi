// Register before Mode Watcher applies storage events and changes the view to be captured.
import '@yomi/svelte-ui/mode-toggle/storage-events';
import { mount } from 'svelte';
import { OffscreenDownloads } from '@/lib/model-downloads.svelte';
import { SettingsState } from '@/lib/settings-state.svelte';
import App from './App.svelte';
import '@/lib/styles.css';

const downloads = new OffscreenDownloads();
mount(App, {
	target: document.body,
	props: { settings: await SettingsState.load(), downloads }
});
