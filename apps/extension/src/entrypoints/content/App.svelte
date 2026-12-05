<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import ImageFrame from './ImageFrame.svelte';
	import type { Reader } from './reader.svelte';

	let { reader }: { reader: Reader } = $props();

	const dark = new MediaQuery('prefers-color-scheme: dark');
</script>

<div class={['font-sans text-foreground antialiased', dark.current && 'dark']}>
	{#each reader.shown as image (image)}
		{#if image.isVisible}
			<ImageFrame {image} {reader} hovered={reader.hovered === image} />
		{/if}
	{/each}
</div>
