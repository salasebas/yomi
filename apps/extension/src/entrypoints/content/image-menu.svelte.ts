import type { Reader } from '@yomi/reader';
import { ImageMenuClick, type ImageMenuState } from '@/lib/messages';

/** Runs the right-click menu's items on the image the user right-clicked, and keeps the menu's labels in step with the image under the pointer. */
export function connectImageMenu(reader: Reader): () => void {
	let target: HTMLImageElement | undefined;
	const onContextMenu = (event: MouseEvent) => {
		target = event.target instanceof HTMLImageElement ? event.target : undefined;
	};
	const onMessage = (message: unknown) => {
		const click = ImageMenuClick.safeParse(message);
		if (!click.success || !target) return;
		switch (click.data.item) {
			case 'translate':
				reader.translateElement(target);
				return;
			case 'toggle-original':
				reader.toggleOriginal(target);
				return;
			case 'download':
				reader.downloadElement(target);
				return;
			case 'download-all':
				void reader.downloadAll();
				return;
			default: {
				const _exhaustive: never = click.data.item;
				return _exhaustive;
			}
		}
	};
	document.addEventListener('contextmenu', onContextMenu, true);
	browser.runtime.onMessage.addListener(onMessage);

	let sent = '';
	const stopSync = $effect.root(() => {
		$effect(() => {
			const image = reader.hovered;
			const state: ImageMenuState = {
				type: 'image-menu-state',
				working: image?.status.kind === 'working',
				translated: image?.status.kind === 'done',
				showsOriginal: image?.showOriginal ?? false,
				downloading: image?.download.kind === 'saving',
				canDownloadAll:
					!reader.savingAll && reader.images.some((known) => known.status.kind === 'done')
			};
			const key = JSON.stringify(state);
			if (key === sent) return;
			sent = key;
			void browser.runtime.sendMessage(state);
		});
	});

	return () => {
		stopSync();
		document.removeEventListener('contextmenu', onContextMenu, true);
		browser.runtime.onMessage.removeListener(onMessage);
	};
}
