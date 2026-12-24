import type { ViewportRect } from './area';
import {
	anchorUnder,
	documentRect,
	intersect,
	placeOver,
	samePlacement
} from './page-image.svelte';
import type { ImageStatus, Placement } from './page-image.svelte';

function documentBox({ x, y, width, height }: ViewportRect) {
	return documentRect({ left: x, top: y, width, height });
}

/** Where the anchor's own content starts, which moves when the anchor scrolls. */
function originOf(anchor: Element): { left: number; top: number } {
	const { left, top } = documentRect(anchor.getBoundingClientRect());
	return anchor === document.documentElement
		? { left, top }
		: { left: left - anchor.scrollLeft, top: top - anchor.scrollTop };
}

/** An area of the tab the user selected, translated from a capture of the screen. */
export class PageArea {
	placement: Placement;
	status = $state.raw<ImageStatus>({ kind: 'idle' });
	showOriginal = $state(false);

	/** What the area was selected on. The area moves, scrolls and is clipped with it. */
	private anchor: Element;
	private offset: { left: number; top: number };

	constructor(rect: ViewportRect) {
		this.anchor = anchorUnder(rect);
		this.placement = $state.raw(placeOver(this.anchor, documentBox(rect)));
		this.offset = this.offsetFrom(this.anchor);
	}

	/** Where the part of the area that shows is in the viewport now. */
	viewportRect(): ViewportRect {
		const { left, top, width, height } = this.placement.visible;
		return { x: left - window.scrollX, y: top - window.scrollY, width, height };
	}

	pin(rect: ViewportRect): void {
		this.anchor = anchorUnder(rect);
		this.placement = placeOver(this.anchor, documentBox(rect));
		this.offset = this.offsetFrom(this.anchor);
	}

	/** Follows the anchor. When a viewer removes or hides it to turn the page, the area stays in place. */
	measure(): void {
		if (!this.anchor.isConnected || !this.anchor.checkVisibility()) {
			this.anchor = anchorUnder(this.viewportRect());
			this.offset = this.offsetFrom(this.anchor);
		}
		const origin = originOf(this.anchor);
		const content = {
			...this.placement.content,
			left: origin.left + this.offset.left,
			top: origin.top + this.offset.top
		};
		const next = placeOver(
			this.anchor,
			content,
			this.anchor === document.documentElement
				? content
				: intersect(content, documentRect(this.anchor.getBoundingClientRect()))
		);
		if (!samePlacement(next, this.placement)) this.placement = next;
	}

	get isVisible(): boolean {
		const { visible } = this.placement;
		return visible.width > 0 && visible.height > 0;
	}

	isWorkingOn(jobId: string): boolean {
		return this.status.kind === 'working' && this.status.jobId === jobId;
	}

	private offsetFrom(anchor: Element): { left: number; top: number } {
		const origin = originOf(anchor);
		const { left, top } = this.placement.content;
		return { left: left - origin.left, top: top - origin.top };
	}
}
