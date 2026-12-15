<script lang="ts">
	import {
		drawLayout,
		layoutPage,
		textArea,
		type PageRegion,
		type TextLayout,
		type TranslatedPage
	} from '@yomi/engine';
	import { LETTERING_FONT, loadLetteringFont } from '../font';
	import type { DecodedPatch } from '../page-image.svelte';

	/** The backing store never grows past this many pixels per side. */
	const MAX_CANVAS_SIDE = 4096;

	let {
		page,
		patches,
		width,
		height,
		fontUrl,
		selectable
	}: {
		page: TranslatedPage;
		patches: readonly DecodedPatch[];
		width: number;
		height: number;
		fontUrl: string;
		/** Put each translation over its lettering as transparent, selectable text. */
		selectable: boolean;
	} = $props();

	let latestDraw = 0;
	/** The translations as the canvas set them, in image pixels. */
	let lettering = $state.raw<{ region: PageRegion; layout: TextLayout }[]>([]);

	/** Svelte draws again when a prop read before the first `await` changes, so all of them are read there. */
	async function draw(canvas: HTMLCanvasElement) {
		const scene = { page, patches, width, height };
		const id = ++latestDraw;
		await loadLetteringFont(fontUrl);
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
		const layouts = layoutPage(context, scene.page, LETTERING_FONT);
		for (const { region, layout } of layouts) drawLayout(context, region, layout, LETTERING_FONT);
		lettering = layouts;
	}

	/** Sets a translation over its lettering, at the size and line height the canvas used. */
	function placeTranslation(region: PageRegion, layout: TextLayout) {
		const scaleX = width / page.width;
		const scaleY = height / page.height;
		const scale = Math.min(scaleX, scaleY);
		const area = textArea(region);
		return (node: HTMLElement) => {
			node.style.left = `${area.x1 * scaleX}px`;
			node.style.top = `${((area.y1 + area.y2) * scaleY) / 2}px`;
			node.style.width = `${(area.x2 - area.x1) * scaleX}px`;
			node.style.height = `${layout.lines.length * layout.lineHeight * scale}px`;
			node.style.fontFamily = LETTERING_FONT;
			node.style.fontSize = `${layout.fontSize * scale}px`;
			node.style.lineHeight = `${layout.lineHeight * scale}px`;
		};
	}
</script>

<canvas
	aria-hidden="true"
	class="absolute inset-0 size-full"
	{@attach (canvas) => void draw(canvas)}
></canvas>
{#if selectable}
	{#each lettering as { region, layout }, index (index)}
		<p
			class="absolute m-0 -translate-y-1/2 p-0 text-center font-bold tracking-normal whitespace-pre text-transparent select-text"
			data-yomi-translation
			{@attach placeTranslation(region, layout)}
		>
			{#each layout.lines as line, lineIndex (lineIndex)}
				<span
					class="pointer-events-auto absolute inset-x-0"
					{@attach (node) => {
						node.style.top = `${lineIndex}lh`;
					}}>{region.translation.slice(line.start, layout.lines[lineIndex + 1]?.start)}</span
				>
			{/each}
		</p>
	{/each}
{:else}
	<ol class="sr-only" data-yomi-translations>
		{#each page.regions as region, index (index)}
			<li>{region.translation}</li>
		{/each}
	</ol>
{/if}
