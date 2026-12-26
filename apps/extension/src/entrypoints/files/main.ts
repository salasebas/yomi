// Register before Mode Watcher applies storage events and changes the view to be captured.
import '@yomi/svelte-ui/mode-toggle/storage-events';
import { mount } from 'svelte';
import { SettingsState } from '@/lib/settings-state.svelte';
import App from './App.svelte';
import '@/lib/styles.css';

// The reader puts a volume at its own saved page.
history.scrollRestoration = 'manual';

mount(App, {
	target: document.body,
	props: { settings: await SettingsState.load() }
});
