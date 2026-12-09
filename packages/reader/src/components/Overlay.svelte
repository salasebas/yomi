<script lang="ts">
	import { drawLayout, layoutPage, type TranslatedPage } from '@yomi/engine';
	import { LETTERING_FONT, loadLetteringFont } from '../font';
	import type { DecodedPatch } from '../page-image.svelte';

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

	/** The latest draw; an earlier one still waiting for the font gives way to it. */
	let latest = 0;

	/**
	 * Draws the patches and the lettering in one task once the font is ready, so no frame shows a
	 * cleared bubble without its text. Every prop it draws is read before the wait, so a change to
	 * any of them draws again.
	 */
	async function draw(canvas: HTMLCanvasElement) {
		const scene = { page, patches, width, height };
		const id = ++latest;
		await loadLetteringFont(fontUrl);
		if (id !== latest) return;
		const ratio = Math.min(
			window.devicePixelRatio || 1,
			MAX_CANVAS_SIDE / Math.max(scene.width, scene.height)
		);
		canvas.width = Math.max(1, Math.round(scene.width * ratio));
		canvas.height = Math.max(1, Math.round(scene.height * ratio));
		const context = canvas.getContext('2d');
		if (!context) return;
		context.setTransform(
			canvas.width / scene.page.width,
			0,
			0,
			canvas.height / scene.page.height,
			0,
			0
		);
		for (const patch of scene.patches) context.drawImage(patch.bitmap, patch.box.x1, patch.box.y1);
		for (const { region, layout } of layoutPage(context, scene.page, LETTERING_FONT)) {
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
