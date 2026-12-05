import { Reader } from '@yomi/reader';
import { mount, unmount } from 'svelte';
import { loadSettings, readerSettings, watchSettings } from '@/lib/settings';
import App from './App.svelte';
import { OffscreenConnection } from './connection';
import '@/lib/styles.css';

export default defineContentScript({
	matches: ['<all_urls>'],
	cssInjectionMode: 'ui',
	async main(ctx) {
		const settings = await loadSettings();
		const reader = new Reader(
			new OffscreenConnection(),
			readerSettings(settings, location.hostname)
		);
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
		const unwatch = watchSettings((next) =>
			reader.updateSettings(readerSettings(next, location.hostname))
		);
		ctx.onInvalidated(() => {
			stop();
			unwatch();
		});
	}
});
