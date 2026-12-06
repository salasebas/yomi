import { Reader } from '@yomi/reader';
import { mount, unmount } from 'svelte';
import { AreaRequest } from '@/lib/messages';
import { loadSettings, readerSettings, watchSettings, type Settings } from '@/lib/settings';
import App from './App.svelte';
import { OffscreenConnection } from './connection';
import '@/lib/styles.css';

/**
 * WXT's shadow root reset, `:host { all: initial !important }`, also clears the position and
 * z-index WXT sets on the host, which leaves the overlay under any positioned page content. These
 * rules come after the reset and restore them.
 */
const HOST_CSS = `:host {
	display: block !important;
	position: relative !important;
	z-index: 2147483647 !important;
	width: 0 !important;
	height: 0 !important;
	overflow: visible !important;
}`;

export default defineContentScript({
	matches: ['<all_urls>'],
	cssInjectionMode: 'ui',
	async main(ctx) {
		let settings: Settings;
		const ui = await createShadowRootUi(ctx, {
			name: 'yomi-reader',
			position: 'overlay',
			css: HOST_CSS,
			anchor: 'html',
			append: 'first',
			onMount(container) {
				const connection = new OffscreenConnection();
				const reader = new Reader(connection, readerSettings(settings, location.hostname));
				const app = mount(App, { target: container, props: { reader } });
				const stop = reader.start();
				return {
					reader,
					dispose() {
						stop();
						connection.disconnect();
						void unmount(app);
					}
				};
			},
			onRemove(session) {
				session?.dispose();
			}
		});
		if (ctx.isInvalid) return;

		function applySettings(next: Settings): void {
			settings = next;
			if (!settings.enabled) {
				if (ui.mounted) ui.remove();
			} else if (ui.mounted) {
				ui.mounted.reader.updateSettings(readerSettings(settings, location.hostname));
			} else {
				ui.mount();
			}
		}

		const onMessage = (message: unknown) => {
			const request = AreaRequest.safeParse(message);
			const reader = ui.mounted?.reader;
			if (!request.success || !reader) return;
			void (request.data.command === 'select-area' ? reader.selectArea() : reader.repeatArea());
		};
		browser.runtime.onMessage.addListener(onMessage);
		ctx.onInvalidated(() => browser.runtime.onMessage.removeListener(onMessage));

		let receivedUpdate = false;
		const unwatch = watchSettings((next) => {
			receivedUpdate = true;
			applySettings(next);
		});
		ctx.onInvalidated(unwatch);
		const initial = await loadSettings();
		if (!ctx.isInvalid && !receivedUpdate) applySettings(initial);
	}
});
