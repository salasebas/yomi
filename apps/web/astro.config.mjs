// @ts-check
import { defineConfig } from 'astro/config';

import svelte from '@astrojs/svelte';
import tailwindcss from '@tailwindcss/vite';
import { modelLibraries } from './integrations/model-libraries';

// https://astro.build/config
export default defineConfig({
	integrations: [svelte(), modelLibraries()],

	vite: {
		worker: { format: 'es' },
		plugins: [tailwindcss()],
		// Astro hydrates <ModeWatcher client:load /> from the package file, so Vite must not
		// pre-bundle a second copy for the svelte-ui imports; the two would not share the mode.
		optimizeDeps: { exclude: ['mode-watcher'] }
	}
});
