<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		id,
		eyebrow,
		title,
		children
	}: { id: string; eyebrow?: string; title: string; children?: Snippet } = $props();
</script>

<header class="flex max-w-2xl flex-col gap-4">
	{#if eyebrow}<p class="text-sm font-medium text-primary">{eyebrow}</p>{/if}
	<h2 {id} class="text-title font-semibold text-balance">{title}</h2>
	{#if children}
		<p class="text-lg text-pretty text-muted-foreground">{@render children()}</p>
	{/if}
</header>
