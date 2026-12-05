import { mount } from 'svelte';
import { ModelDownloads } from '@/lib/model-downloads.svelte';
import { SettingsState } from '@/lib/settings-state.svelte';
import App from './App.svelte';
import '@/lib/styles.css';

const downloads = new ModelDownloads();
mount(App, {
	target: document.body,
	props: { settings: await SettingsState.load(), downloads }
});
