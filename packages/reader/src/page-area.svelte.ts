import type { ViewportRect } from './area';
import type { Placement, ImageStatus } from './page-image.svelte';

function placementOf(rect: ViewportRect): Placement {
	const content = {
		left: rect.x + window.scrollX,
		top: rect.y + window.scrollY,
		width: rect.width,
		height: rect.height
	};
	return { content, visible: content, footerBelow: false };
}

/** An area of the tab the user selected, translated from a capture of the screen. */
export class PageArea {
	placement: Placement;
	status = $state.raw<ImageStatus>({ kind: 'idle' });
	showOriginal = $state(false);

	constructor(rect: ViewportRect) {
		this.placement = $state(placementOf(rect));
	}

	/** Where the area shows in the viewport now. */
	viewportRect(): ViewportRect {
		const { left, top, width, height } = this.placement.content;
		return { x: left - window.scrollX, y: top - window.scrollY, width, height };
	}

	/** Pins the area to `rect` of the viewport as it is now, so it scrolls with the page. */
	pin(rect: ViewportRect): void {
		this.placement = placementOf(rect);
	}

	isWorkingOn(jobId: string): boolean {
		return this.status.kind === 'working' && this.status.jobId === jobId;
	}
}
