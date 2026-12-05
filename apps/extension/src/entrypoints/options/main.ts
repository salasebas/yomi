import { mount } from 'svelte';
import { SettingsState } from '@/lib/settings-state.svelte';
import App from './App.svelte';
import '@/lib/styles.css';

mount(App, { target: document.body, props: { settings: await SettingsState.load() } });
