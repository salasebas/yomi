<script lang="ts">
	import { drawLayout, layoutPage, type TranslatedPage } from '@yomi/engine';
	import { LETTERING_FONT, loadLetteringFont } from '../font';
	import type { DecodedPatch } from '../translation.svelte';

	/** The backing store never grows past this many pixels per side. */
	const MAX_CANVAS_SIDE = 4096;

	let {
		page,
		patches,
		width,
		height,
		fontUrl
	}: {
		page: TranslatedPage;
		patches: readonly DecodedPatch[];
		width: number;
		height: number;
		fontUrl: string;
	} = $props();

	async function draw(canvas: HTMLCanvasElement) {
		const ratio = Math.min(window.devicePixelRatio || 1, MAX_CANVAS_SIDE / Math.max(width, height));
		canvas.width = Math.max(1, Math.round(width * ratio));
		canvas.height = Math.max(1, Math.round(height * ratio));
		const context = canvas.getContext('2d');
		if (!context) return;
		context.setTransform(canvas.width / page.width, 0, 0, canvas.height / page.height, 0, 0);
		for (const patch of patches) context.drawImage(patch.bitmap, patch.box.x1, patch.box.y1);
		await loadLetteringFont(fontUrl);
		for (const { region, layout } of layoutPage(context, page, LETTERING_FONT)) {
			drawLayout(context, region, layout, LETTERING_FONT);
		}
	}
</script>

<canvas
	aria-hidden="true"
	class="absolute inset-0 size-full"
	{@attach (canvas) => void draw(canvas)}
></canvas>
<ol class="sr-only" data-yomi-translations>
	{#each page.regions as region, index (index)}
		<li>{region.translation}</li>
	{/each}
</ol>
