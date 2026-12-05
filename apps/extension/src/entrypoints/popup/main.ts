import { mount } from 'svelte';
import { siteOf } from '@/lib/settings';
import { SettingsState } from '@/lib/settings-state.svelte';
import App from './App.svelte';
import '@/lib/styles.css';

const [settings, [tab]] = await Promise.all([
	SettingsState.load(),
	browser.tabs.query({ active: true, currentWindow: true })
]);

mount(App, { target: document.body, props: { settings, site: siteOf(tab?.url) } });
