<script lang="ts">
	import type { Reader } from '../reader.svelte';
	import ChapterPanel from './ChapterPanel.svelte';
	import ImageFrame from './ImageFrame.svelte';

	let { reader }: { reader: Reader } = $props();
</script>

{#each reader.shown as image (image)}
	{#if image.isVisible}
		<ImageFrame {image} {reader} hovered={reader.hovered === image} />
	{/if}
{/each}
<ChapterPanel {reader} />
