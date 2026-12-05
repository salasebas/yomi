import { mount, unmount } from 'svelte';
import { loadSettings, watchSettings } from '@/lib/settings';
import App from './App.svelte';
import { Reader } from './reader.svelte';
import '@/lib/styles.css';

export default defineContentScript({
	matches: ['<all_urls>'],
	cssInjectionMode: 'ui',
	async main(ctx) {
		const reader = new Reader(await loadSettings());
		const ui = await createShadowRootUi(ctx, {
			name: 'yomi-reader',
			position: 'overlay',
			zIndex: 2147483647,
			anchor: 'html',
			append: 'first',
			onMount: (container) => mount(App, { target: container, props: { reader } }),
			onRemove: (app) => {
				if (app) void unmount(app);
			}
		});
		ui.mount();
		const stop = reader.start();
		const unwatch = watchSettings((settings) => reader.updateSettings(settings));
		ctx.onInvalidated(() => {
			stop();
			unwatch();
		});
	}
});
