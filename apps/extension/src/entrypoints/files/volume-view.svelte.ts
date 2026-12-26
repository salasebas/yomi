import type { ReadingLayout } from '@/lib/settings';
import type { Volume } from '@/lib/volume/volume';

/** Pages Yomi translates after the ones shown, so the next pages are ready when the reader turns to them. */
const AHEAD_PAGES = 4;

/** Page images kept on each side of the page being read. Must cover what `nearby` loads. */
const KEPT_PAGES = 8;

/** A page's image, or why there is none; `ratio` is its width over its height once it was shown. */
export type PageState = { readonly ratio?: number } & (
	| { readonly kind: 'idle' }
	| { readonly kind: 'loading' }
	| { readonly kind: 'loaded'; readonly url: string }
	| { readonly kind: 'failed'; readonly message: string }
);

/** An open volume: which pages are shown, and the page images near them. */
export class VolumeView {
	/** The first page shown; in double page layout, the first page of the spread. */
	current = $state(0);
	pages = $state<PageState[]>([]);
	private closed = false;

	readonly volume: Volume;
	/** The address the volume's pages are translated as, from `volumePageUrl`. */
	readonly pageUrl: string;

	constructor({ volume, start, pageUrl }: { volume: Volume; start: number; pageUrl: string }) {
		this.volume = volume;
		this.pageUrl = pageUrl;
		this.pages = volume.pages.map(() => ({ kind: 'idle' }));
		this.current = Math.min(Math.max(0, start), volume.pages.length - 1);
	}

	get count(): number {
		return this.volume.pages.length;
	}

	/** The pages on screen: one, or two side by side in double page layout. */
	shown(layout: ReadingLayout): number[] {
		const first = this.spreadStart(layout, this.current);
		return layout === 'double' && first + 1 < this.count ? [first, first + 1] : [first];
	}

	/** The pages shown and the next few, in reading order: the pages to translate now. */
	ahead(layout: ReadingLayout): number[] {
		const shown = this.shown(layout);
		const last = shown.at(-1) ?? 0;
		const next = Array.from({ length: AHEAD_PAGES }, (_, offset) => last + 1 + offset);
		return [...shown, ...next.filter((index) => index < this.count)];
	}

	private nearby(layout: ReadingLayout): number[] {
		return [this.spreadStart(layout, this.current) - 1, ...this.ahead(layout)];
	}

	spreadStart(layout: ReadingLayout, index: number): number {
		return layout === 'double' ? index - (index % 2) : index;
	}

	/** Turns `step` screens forward, or back when negative, staying inside the volume. */
	turn(layout: ReadingLayout, step: number): void {
		const size = layout === 'double' ? 2 : 1;
		const target = this.spreadStart(layout, this.current) + step * size;
		this.current = this.spreadStart(layout, Math.min(Math.max(0, target), this.count - 1));
	}

	/** Loads the images near the page being read, and frees those far from it. */
	loadNearby(layout: ReadingLayout): void {
		for (const index of this.nearby(layout)) this.load(index);
		for (const [index, page] of this.pages.entries()) {
			if (page.kind !== 'loaded' || this.isKept(index)) continue;
			URL.revokeObjectURL(page.url);
			this.pages[index] = { kind: 'idle', ratio: page.ratio };
		}
	}

	/** Remembers the page's shape, so its place keeps its size after its image is freed. */
	setRatio(index: number, ratio: number): void {
		const page = this.pages[index];
		if (page) this.pages[index] = { ...page, ratio };
	}

	private isKept(index: number): boolean {
		return Math.abs(index - this.current) <= KEPT_PAGES;
	}

	private load(index: number): void {
		const page = this.volume.pages[index];
		const state = this.pages[index];
		if (!page || state?.kind !== 'idle') return;
		const { ratio } = state;
		this.pages[index] = { kind: 'loading', ratio };
		page.load().then(
			(blob) => {
				if (this.closed) return;
				this.pages[index] = this.isKept(index)
					? { kind: 'loaded', url: URL.createObjectURL(blob), ratio }
					: { kind: 'idle', ratio };
			},
			(error: unknown) => {
				this.pages[index] = { kind: 'failed', message: String(error), ratio };
			}
		);
	}

	close(): void {
		this.closed = true;
		for (const page of this.pages) if (page.kind === 'loaded') URL.revokeObjectURL(page.url);
		this.volume.close();
	}
}
