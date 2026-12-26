import type { ReadingLayout } from '@/lib/settings';
import type { Volume } from '@/lib/volume/volume';

const AHEAD_PAGES = 4;

/** Page images kept on each side of the ones `nearby` loads. */
const KEPT_PAGES = 5;

/** A page's image, or why there is none; `ratio` is its width over its height once it was shown. */
export type PageState = { readonly ratio?: number } & (
	| { readonly kind: 'idle' }
	| { readonly kind: 'loading' }
	| { readonly kind: 'loaded'; readonly url: string }
	| { readonly kind: 'failed'; readonly message: string }
);

export class VolumeView {
	/** The first page shown; in double page layout, the first page of the spread. */
	current = $state(0);
	pages = $state<PageState[]>([]);
	/** The pages of the long strip in the viewport, in reading order. */
	inViewport = $state.raw<readonly number[]>([]);
	private kept = { first: 0, last: 0 };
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

	/** The pages on screen, in reading order. */
	shown(layout: ReadingLayout): readonly number[] {
		if (layout === 'strip' && this.inViewport.length > 0) return this.inViewport;
		const first = this.spreadStart(layout, this.current);
		return layout === 'double' && first + 1 < this.count ? [first, first + 1] : [first];
	}

	/** The pages to translate now, in reading order; none until the long strip knows its viewport. */
	toTranslate(layout: ReadingLayout): readonly number[] {
		return layout === 'strip' && this.inViewport.length === 0 ? [] : this.ahead(layout);
	}

	/** The pages shown and the next few, in reading order. */
	private ahead(layout: ReadingLayout): number[] {
		const shown = this.shown(layout);
		const last = shown.at(-1) ?? 0;
		const next = Array.from({ length: AHEAD_PAGES }, (_, offset) => last + 1 + offset);
		return [...shown, ...next.filter((index) => index < this.count)];
	}

	private nearby(layout: ReadingLayout): number[] {
		const ahead = this.ahead(layout);
		return [(ahead[0] ?? 0) - 1, ...ahead];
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
		const nearby = this.nearby(layout);
		this.kept = {
			first: Math.min(...nearby) - KEPT_PAGES,
			last: Math.max(...nearby) + KEPT_PAGES
		};
		for (const index of nearby) this.load(index);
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
		return index >= this.kept.first && index <= this.kept.last;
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
