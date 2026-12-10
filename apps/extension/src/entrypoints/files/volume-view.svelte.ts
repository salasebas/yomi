import type { ReadingLayout } from '@/lib/settings';
import type { Volume } from '@/lib/volume/volume';

/** Pages Yomi translates after the ones shown, so the next pages are ready when the reader turns to them. */
const AHEAD_PAGES = 4;

export type PageState =
	| { readonly kind: 'idle' }
	| { readonly kind: 'loading' }
	| { readonly kind: 'loaded'; readonly url: string }
	| { readonly kind: 'failed'; readonly message: string };

/** An open volume: which pages are shown, and the page images loaded so far. */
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

	/** The pages to have loaded: the one before those shown, and those to translate now. */
	nearby(layout: ReadingLayout): number[] {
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

	/** Reads the page's image once; later calls do nothing. */
	load(index: number): void {
		const page = this.volume.pages[index];
		if (!page || this.pages[index]?.kind !== 'idle') return;
		this.pages[index] = { kind: 'loading' };
		page.load().then(
			(blob) => {
				if (this.closed) return;
				this.pages[index] = { kind: 'loaded', url: URL.createObjectURL(blob) };
			},
			(error: unknown) => {
				this.pages[index] = { kind: 'failed', message: String(error) };
			}
		);
	}

	close(): void {
		this.closed = true;
		for (const page of this.pages) if (page.kind === 'loaded') URL.revokeObjectURL(page.url);
		this.volume.close();
	}
}
