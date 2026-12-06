import { Reader, type PageImage } from '@yomi/reader';
import { mount, unmount } from 'svelte';
import { TabRequest } from '@/lib/messages';
import { loadSettings, readerSettings, watchSettings, type Settings } from '@/lib/settings';
import App from './App.svelte';
import { OffscreenConnection } from './connection';
import '@/lib/styles.css';

export default defineContentScript({
	matches: ['<all_urls>'],
	cssInjectionMode: 'ui',
	async main(ctx) {
		let settings: Settings;
		const ui = await createShadowRootUi(ctx, {
			name: 'yomi-reader',
			position: 'overlay',
			zIndex: 2147483647,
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

		let rightClicked: PageImage | undefined;
		ctx.addEventListener(
			document,
			'contextmenu',
			(event) => (rightClicked = ui.mounted?.reader.imageAt(event.clientX, event.clientY)),
			{ capture: true }
		);
		const onMessage = (message: unknown) => {
			const request = TabRequest.safeParse(message);
			const reader = ui.mounted?.reader;
			if (!request.success || !reader) return;
			switch (request.data.type) {
				case 'command':
					reader.run(request.data.command);
					return;
				case 'image-menu':
					if (!rightClicked) return;
					if (request.data.action === 'translate') reader.showTranslation(rightClicked);
					else reader.showOriginal(rightClicked);
					return;
				default: {
					const _exhaustive: never = request.data;
					return _exhaustive;
				}
			}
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
