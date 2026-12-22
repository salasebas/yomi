<script lang="ts">
	import { Label } from '@yomi/svelte-ui/components/label';
	import type { Snippet } from 'svelte';

	let {
		title,
		description,
		error,
		labelFor,
		children
	}: {
		title: string;
		description?: string;
		error?: string;
		/** The id of the control the title labels. */
		labelFor?: string;
		children: Snippet;
	} = $props();
</script>

<div class="flex items-center justify-between gap-6 px-4 py-3.5">
	<div class="flex min-w-0 flex-col gap-1 text-sm">
		{#if labelFor}
			<Label for={labelFor}>{title}</Label>
		{:else}
			<span class="font-medium break-words">{title}</span>
		{/if}
		{#if description}
			<span class="text-pretty text-muted-foreground tabular-nums">{description}</span>
		{/if}
		{#if error}
			<span class="text-destructive">{error}</span>
		{/if}
	</div>
	<div class="shrink-0">{@render children()}</div>
</div>
