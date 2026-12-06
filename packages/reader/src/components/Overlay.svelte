<script lang="ts">
	import type { PageRegion, TargetLanguage, TranslatedPage } from '@yomi/engine';
	import { drawTranslation } from '../drawing';
	import { fontOf, loadLetteringFont, type FontUrl, type LetteringPreferences } from '../lettering';
	import type { DecodedPatch } from '../page-image.svelte';

	/** The backing store never grows past this many pixels per side. */
	const MAX_CANVAS_SIDE = 4096;

	let {
		page,
		patches,
		width,
		height,
		fontUrl,
		lettering,
		targetLanguage,
		hiddenRegion
	}: {
		page: TranslatedPage;
		patches: readonly DecodedPatch[];
		width: number;
		height: number;
		fontUrl: FontUrl;
		lettering: LetteringPreferences;
		targetLanguage: TargetLanguage;
		/** A region whose translation the user is typing over the page, so the canvas leaves it out. */
		hiddenRegion?: PageRegion;
	} = $props();

	let latestDraw = 0;

	/** Svelte draws again when a prop read before the first `await` changes, so all of them are read there. */
	async function draw(canvas: HTMLCanvasElement) {
		const drawn = { ...page, regions: page.regions.filter((region) => region !== hiddenRegion) };
		const scene = { page: drawn, patches, width, height, lettering, targetLanguage };
		const id = ++latestDraw;
		const font = fontOf(scene.lettering, scene.targetLanguage);
		await loadLetteringFont(font, fontUrl(font), document.fonts);
		if (id !== latestDraw) return;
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
		drawTranslation(context, scene, {
			lettering: scene.lettering,
			scale: scene.width / scene.page.width
		});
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
