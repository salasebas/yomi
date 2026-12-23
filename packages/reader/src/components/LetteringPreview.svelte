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

	/** A 16:9 crop of a playground page, Pepper&Carrot episode 1, that Yomi's pipeline cleaned. */
	const ARTWORK = { width: 720, height: 405 };

	const SAMPLES: Record<TargetLanguage, { readonly bubble: string; readonly effect: string }> = {
		en: { bubble: '…and that should do it!', effect: 'Sprinkle sprinkle' },
		es: { bubble: '…¡y con esto, listo!', effect: 'Chis, chis' }
	};

	const page: TranslatedPage = $derived({
		...ARTWORK,
		regions: [
			{
				kind: 'bubble',
				bubble: { x1: 280, y1: 33, x2: 440, y2: 123 },
				texts: [{ x1: 307, y1: 52, x2: 413, y2: 106 }],
				source: '…これで出来上がり',
				translation: SAMPLES[language].bubble
			},
			{
				kind: 'free',
				texts: [{ x1: 253, y1: 218, x2: 331, y2: 280 }],
				source: 'ぱらぱら',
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

<figure class="flex flex-col gap-2">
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
	<figcaption class="text-xs text-muted-foreground">
		<a
			class="underline underline-offset-4"
			href="https://www.peppercarrot.com/"
			target="_blank"
			rel="noreferrer">Pepper&amp;Carrot</a
		>
		by David Revoy,
		<a
			class="underline underline-offset-4"
			href="https://creativecommons.org/licenses/by/4.0/"
			target="_blank"
			rel="noreferrer">CC BY 4.0</a
		>, with its text removed by Yomi.
	</figcaption>
</figure>
