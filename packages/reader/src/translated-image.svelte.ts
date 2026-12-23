import {
	letteringOf,
	type Box,
	type HexColor,
	type Lettering,
	type PageRegion,
	type TargetLanguage,
	type TranslatedPage
} from '@yomi/engine';
import type { EncodedPatch, PageSource } from './job';
import type { DecodedPatch, Drawing } from './page-image.svelte';

let lastBubbleId = 0;

/** One region of a translated page, with the patches that remove its source text. */
export class Bubble {
	/** Identifies the bubble while the page is open; regions shift when one is added or removed. */
	readonly id = ++lastBubbleId;
	region: PageRegion;
	/** The background to bring back when the user turns it on again. Paper white at first. */
	lastBackground = $state<HexColor>('#ffffff');

	constructor(
		region: PageRegion,
		readonly patches: readonly DecodedPatch[],
		/** The patches as the job sent them, to draw the image again at full resolution. */
		readonly encodedPatches: readonly EncodedPatch[]
	) {
		this.region = $state.raw(region);
	}

	get lettering(): Lettering {
		return letteringOf(this.region);
	}
}

/** What the user is waiting for on a translated page, at most one thing at a time. */
export type PendingEdit =
	| { readonly kind: 'translate-bubble'; readonly bubbleId: number }
	| { readonly kind: 'read-area'; readonly box: Box };

/**
 * A translated image, which the user can fix by hand. Every change marks it edited and calls
 * `onEdit`, which saves it.
 */
export class TranslatedImage implements Drawing {
	bubbles: readonly Bubble[];
	edited: boolean;
	pending = $state.raw<PendingEdit | undefined>();
	/** Why the last edit failed. */
	error = $state<string | undefined>();

	readonly source: PageSource;
	private readonly width: number;
	private readonly height: number;
	private readonly onEdit: () => void;

	constructor(input: {
		source: PageSource;
		width: number;
		height: number;
		bubbles: readonly Bubble[];
		edited: boolean;
		onEdit: () => void;
	}) {
		this.source = input.source;
		this.width = input.width;
		this.height = input.height;
		this.onEdit = input.onEdit;
		this.bubbles = $state.raw(input.bubbles);
		this.edited = $state(input.edited);
	}

	get targetLanguage(): TargetLanguage {
		return this.source.targetLanguage;
	}

	readonly page: TranslatedPage = $derived.by(() => ({
		width: this.width,
		height: this.height,
		regions: this.bubbles.map((bubble) => bubble.region)
	}));

	readonly patches: readonly DecodedPatch[] = $derived.by(() =>
		this.bubbles.flatMap((bubble) => bubble.patches)
	);

	find(bubbleId: number | undefined): Bubble | undefined {
		return this.bubbles.find((bubble) => bubble.id === bubbleId);
	}

	update(bubble: Bubble, change: Partial<Pick<PageRegion, 'source' | 'translation'>>): void {
		bubble.region = { ...bubble.region, ...change };
		this.changed();
	}

	restyle(bubble: Bubble, change: Partial<Lettering>): void {
		bubble.region = { ...bubble.region, lettering: { ...bubble.lettering, ...change } };
		this.changed();
	}

	/** Puts `bubble` above every other bubble, or below with `'back'`. */
	reorder(bubble: Bubble, to: 'front' | 'back'): void {
		const layers = this.bubbles
			.filter((other) => other !== bubble)
			.map((other) => other.lettering.layer);
		const layer = to === 'front' ? Math.max(0, ...layers) + 1 : Math.min(0, ...layers) - 1;
		this.restyle(bubble, { layer });
	}

	/** Drops a wrong detection; without its patches, the artwork under it shows again. */
	remove(bubble: Bubble): void {
		this.bubbles = this.bubbles.filter((other) => other !== bubble);
		this.changed();
	}

	insert(bubble: Bubble, index: number): void {
		this.bubbles = this.bubbles.toSpliced(index, 0, bubble);
		this.changed();
	}

	private changed(): void {
		this.edited = true;
		this.error = undefined;
		this.onEdit();
	}
}
