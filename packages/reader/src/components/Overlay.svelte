<script lang="ts">
	import { drawLayout, layoutPage } from '@yomi/engine';
	import { onMount } from 'svelte';
	import { LETTERING_FONT, loadLetteringFont } from '../font';
	import type { TranslatedImage } from '../translated-image.svelte';

	/** The backing store never grows past this many pixels per side. */
	const MAX_CANVAS_SIDE = 4096;

	let {
		translation,
		width,
		height,
		fontUrl,
		hiddenBubbleId
	}: {
		translation: TranslatedImage;
		width: number;
		height: number;
		fontUrl: string;
		/** A bubble whose lettering the user is editing in place, so the canvas leaves it out. */
		hiddenBubbleId?: number;
	} = $props();

	let fontReady = $state(false);

	onMount(() => {
		void loadLetteringFont(fontUrl).then(() => (fontReady = true));
	});

	function draw(canvas: HTMLCanvasElement) {
		const ratio = Math.min(window.devicePixelRatio || 1, MAX_CANVAS_SIDE / Math.max(width, height));
		canvas.width = Math.max(1, Math.round(width * ratio));
		canvas.height = Math.max(1, Math.round(height * ratio));
		const context = canvas.getContext('2d');
		if (!context) return;
		context.setTransform(
			canvas.width / translation.width,
			0,
			0,
			canvas.height / translation.height,
			0,
			0
		);
		const bubbles = translation.bubbles;
		for (const bubble of bubbles) {
			for (const patch of bubble.patches)
				context.drawImage(patch.bitmap, patch.box.x1, patch.box.y1);
		}
		if (!fontReady) return;
		const page = {
			width: translation.width,
			height: translation.height,
			regions: bubbles
				.filter((bubble) => bubble.id !== hiddenBubbleId)
				.map((bubble) => bubble.region)
		};
		for (const { region, layout } of layoutPage(context, page, LETTERING_FONT)) {
			drawLayout(context, region, layout, LETTERING_FONT);
		}
	}
</script>

<canvas aria-hidden="true" class="absolute inset-0 size-full" {@attach draw}></canvas>
<ol class="sr-only" data-yomi-translations>
	{#each translation.bubbles as bubble (bubble.id)}
		<li>{bubble.region.translation}</li>
	{/each}
</ol>
