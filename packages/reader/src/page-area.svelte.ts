import type { ViewportRect } from './area';
import { Translation } from './translation.svelte';

/** An area of the tab the user selected, translated from a capture of the screen. */
export class PageArea extends Translation {
	constructor(readonly rect: ViewportRect) {
		super();
		this.measure();
	}

	/** Pins the area to the document where it is now, so it scrolls with the page. */
	measure(): void {
		this.placement = {
			left: this.rect.x + window.scrollX,
			top: this.rect.y + window.scrollY,
			width: this.rect.width,
			height: this.rect.height
		};
	}

	get isVisible(): boolean {
		return true;
	}
}
