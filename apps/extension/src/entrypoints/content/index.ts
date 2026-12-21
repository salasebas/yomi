import { Reader } from '@yomi/reader';
import { mount, unmount } from 'svelte';
import { AreaRequest } from '@/lib/messages';
import { loadSettings, readerSettings, watchSettings, type Settings } from '@/lib/settings';
import App from './App.svelte';
import { OffscreenConnection } from './connection';
import { connectImageMenu } from './image-menu.svelte';
import '@/lib/styles.css';

export default defineContentScript({
	matches: ['<all_urls>'],
	cssInjectionMode: 'ui',
	async main(ctx) {
		let settings: Settings;
		const ui = await createShadowRootUi(ctx, {
			name: 'yomi-reader',
			position: 'overlay',
			// WXT positions the host with inline styles, which its own `:host { all: initial !important }`
			// reset overrides. Left inline, the host would follow the page's `text-align`, and every frame
			// is placed in document coordinates, so the host sits at the document's origin.
			css: ':host { position: absolute !important; top: 0 !important; left: 0 !important; z-index: 2147483647 !important; }',
			anchor: 'html',
			append: 'first',
			onMount(container) {
				const connection = new OffscreenConnection();
				const reader = new Reader(connection, readerSettings(settings, location.hostname));
				const app = mount(App, { target: container, props: { reader } });
				const stop = reader.start();
				const disconnectMenu = connectImageMenu(reader);
				return {
					reader,
					dispose() {
						disconnectMenu();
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
