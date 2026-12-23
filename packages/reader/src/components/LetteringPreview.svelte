<script lang="ts">
	import type { TargetLanguage, TranslatedPage } from '@yomi/engine';
	import previewUrl from '../assets/lettering-preview.webp?url';
	import type { FontUrl, LetteringPreferences } from '../lettering';
	import type { DecodedPatch } from '../page-image.svelte';
	import Overlay from './Overlay.svelte';

	let {
		lettering,
		language,
		fontUrl
	}: { lettering: LetteringPreferences; language: TargetLanguage; fontUrl: FontUrl } = $props();

	/** A 16:9 crop of the manga page drawn for Yomi's store screenshots, without its text. */
	const ARTWORK = { width: 720, height: 405 };

	const SAMPLES: Record<TargetLanguage, { readonly bubble: string; readonly effect: string }> = {
		en: { bubble: 'Where is that train?', effect: 'Whoosh' },
		es: { bubble: '¿Dónde está el tren?', effect: 'Fiuuu' }
	};

	const page: TranslatedPage = $derived({
		...ARTWORK,
		regions: [
			{
				kind: 'bubble',
				bubble: { x1: 70, y1: 40, x2: 263, y2: 281 },
				texts: [{ x1: 100, y1: 90, x2: 233, y2: 232 }],
				source: '電車はまだかな',
				translation: SAMPLES[language].bubble
			},
			{
				kind: 'free',
				texts: [{ x1: 575, y1: 150, x2: 695, y2: 230 }],
				source: 'ひゅう',
				translation: SAMPLES[language].effect
			}
		]
	});

	async function loadArtwork(): Promise<DecodedPatch> {
		const response = await fetch(previewUrl);
		const bitmap = await createImageBitmap(await response.blob());
		return { box: { x1: 0, y1: 0, x2: ARTWORK.width, y2: ARTWORK.height }, bitmap };
	}

	const artwork = loadArtwork();
	let width = $state(0);
</script>

<div
	class="relative aspect-video overflow-clip rounded-2xl border bg-muted"
	bind:clientWidth={width}
>
	{#await artwork then patch}
		{#if width > 0}
			<Overlay
				{page}
				patches={[patch]}
				{width}
				height={(width * ARTWORK.height) / ARTWORK.width}
				{fontUrl}
				{lettering}
				targetLanguage={language}
			/>
		{/if}
	{:catch}
		<p class="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
			The preview could not load.
		</p>
	{/await}
</div>
