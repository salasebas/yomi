import type { ViewportRect } from './area';
import {
	anchorUnder,
	documentRect,
	intersect,
	isPinned,
	placeOver,
	samePlacement
} from './page-image.svelte';
import type { ImageStatus, Placement, Rect } from './page-image.svelte';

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

function moveBy({ content, frame, visible }: Placement, x: number, y: number): Placement {
	const move = (rect: Rect) => ({ ...rect, left: rect.left + x, top: rect.top + y });
	return { content: move(content), frame: move(frame), visible: move(visible) };
}

/** An area of the tab the user selected, translated from a capture of the screen. */
export class PageArea {
	placement: Placement;
	status = $state.raw<ImageStatus>({ kind: 'idle' });
	requestOrder = $state(0);
	showOriginal = $state(false);

	/** What the area was selected on. The area moves, scrolls and is clipped with it. */
	private anchor: Element;
	private offset: { left: number; top: number };
	private pinned: boolean;
	/** The page's scroll position when the area was last placed. */
	private scroll = { x: window.scrollX, y: window.scrollY };

	constructor(rect: ViewportRect) {
		this.anchor = anchorUnder(rect);
		this.placement = $state.raw(placeOver(this.anchor, documentBox(rect)));
		this.offset = this.offsetFrom(this.anchor);
		this.pinned = isPinned(this.anchor);
	}

	/** Where the part of the area that shows is in the viewport now. */
	viewportRect(): ViewportRect {
		const { left, top, width, height } = this.placement.visible;
		return { x: left - window.scrollX, y: top - window.scrollY, width, height };
	}

	pin(rect: ViewportRect): void {
		this.scroll = { x: window.scrollX, y: window.scrollY };
		this.anchor = anchorUnder(rect);
		this.placement = placeOver(this.anchor, documentBox(rect));
		this.offset = this.offsetFrom(this.anchor);
		this.pinned = isPinned(this.anchor);
	}

	/**
	 * Follows the anchor. When a viewer removes or hides it to turn the page, the area stays in place
	 * until the next page is there: the page behind a fixed viewer, or a bar over a page that
	 * scrolls, does not take the anchor's place.
	 */
	measure(): void {
		const { x, y } = this.scroll;
		this.scroll = { x: window.scrollX, y: window.scrollY };
		if (!this.anchor.isConnected || !this.anchor.checkVisibility()) {
			if (this.pinned && (x !== window.scrollX || y !== window.scrollY)) {
				this.placement = moveBy(this.placement, window.scrollX - x, window.scrollY - y);
			}
			const next = anchorUnder(this.viewportRect());
			if (isPinned(next) !== this.pinned) return;
			this.anchor = next;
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
