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
		if (click.data.item === 'translate') reader.translateElement(target);
		else reader.toggleOriginal(target);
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
				showsOriginal: image?.showOriginal ?? false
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
