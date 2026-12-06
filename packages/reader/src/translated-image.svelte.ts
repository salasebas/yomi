import {
	letteringOf,
	type Box,
	type Lettering,
	type PageRegion,
	type TargetLanguage,
	type TranslatedPage
} from '@yomi/engine';

export interface DecodedPatch {
	readonly box: Box;
	readonly bitmap: ImageBitmap;
}

let lastBubbleId = 0;

/** One region of a translated page, with the patches that remove its source text. */
export class Bubble {
	/** Identifies the bubble while the page is open; regions shift when one is added or removed. */
	readonly id = ++lastBubbleId;
	region: PageRegion;

	constructor(
		region: PageRegion,
		readonly patches: readonly DecodedPatch[]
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
 * A translated image the user can fix by hand. Every change marks it edited and calls `onChange`,
 * which saves it.
 */
export class TranslatedImage {
	bubbles: readonly Bubble[];
	edited: boolean;
	pending = $state.raw<PendingEdit | undefined>();
	/** Why the last edit that needed a model failed. */
	error = $state<string | undefined>();

	/** The URL the page was translated and saved under. */
	readonly jobUrl: string;
	readonly target: TargetLanguage;
	readonly width: number;
	readonly height: number;
	private readonly onChange: () => void;

	constructor(input: {
		jobUrl: string;
		target: TargetLanguage;
		width: number;
		height: number;
		bubbles: readonly Bubble[];
		edited: boolean;
		onChange: () => void;
	}) {
		this.jobUrl = input.jobUrl;
		this.target = input.target;
		this.width = input.width;
		this.height = input.height;
		this.onChange = input.onChange;
		this.bubbles = $state.raw(input.bubbles);
		this.edited = $state(input.edited);
	}

	get page(): TranslatedPage {
		return {
			width: this.width,
			height: this.height,
			regions: this.bubbles.map((bubble) => bubble.region)
		};
	}

	find(bubbleId: number): Bubble | undefined {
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
		this.bubbles = [...this.bubbles.slice(0, index), bubble, ...this.bubbles.slice(index)];
		this.changed();
	}

	private changed(): void {
		this.edited = true;
		this.onChange();
	}
}
