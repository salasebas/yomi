import type { ViewportRect } from './area';
import { Translation } from './translation.svelte';

/** An area of the tab the user selected, translated from a capture of the screen. */
export class PageArea extends Translation {
	constructor(rect: ViewportRect) {
		super();
		this.pin(rect);
	}

	/** Where the area shows in the viewport now. */
	viewportRect(): ViewportRect {
		const { left, top, width, height } = this.placement;
		return { x: left - window.scrollX, y: top - window.scrollY, width, height };
	}

	/** Pins the area to `rect` of the viewport as it is now, so it scrolls with the page. */
	pin(rect: ViewportRect): void {
		this.placement = {
			left: rect.x + window.scrollX,
			top: rect.y + window.scrollY,
			width: rect.width,
			height: rect.height
		};
	}

	get isVisible(): boolean {
		return true;
	}
}
