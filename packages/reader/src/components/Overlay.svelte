<script lang="ts">
	import { drawLayout, layoutPage, type TargetLanguage, type TranslatedPage } from '@yomi/engine';
	import {
		fontOf,
		letteringStyle,
		loadLetteringFont,
		type FontUrl,
		type LetteringPreferences
	} from '../lettering';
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
		language
	}: {
		page: TranslatedPage;
		patches: readonly DecodedPatch[];
		width: number;
		height: number;
		fontUrl: FontUrl;
		lettering: LetteringPreferences;
		language: TargetLanguage;
	} = $props();

	let latestDraw = 0;

	/** Svelte draws again when a prop read before the first `await` changes, so all of them are read there. */
	async function draw(canvas: HTMLCanvasElement) {
		const scene = { page, patches, width, height, lettering, language };
		const id = ++latestDraw;
		const font = fontOf(scene.lettering, scene.language);
		await loadLetteringFont(font, fontUrl(font));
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
		for (const patch of scene.patches) context.drawImage(patch.bitmap, patch.box.x1, patch.box.y1);
		const style = letteringStyle(scene.lettering, scene.language, scene.width / scene.page.width);
		for (const { region, layout } of layoutPage(context, scene.page, style)) {
			drawLayout(context, region, layout, style);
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
