import { mount } from 'svelte';
import { ModelDownloads } from '@/lib/model-downloads.svelte';
import { siteOf } from '@/lib/settings';
import { SettingsState } from '@/lib/settings-state.svelte';
import App from './App.svelte';
import '@/lib/styles.css';

const downloads = new ModelDownloads();
const [settings, [tab]] = await Promise.all([
	SettingsState.load(),
	browser.tabs.query({ active: true, currentWindow: true })
]);

mount(App, { target: document.body, props: { settings, downloads, site: siteOf(tab?.url) } });
