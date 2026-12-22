<script lang="ts">
	import * as Collapsible from '@yomi/svelte-ui/components/collapsible';

	let {
		value,
		label,
		open,
		disabled = false,
		onToggle
	}: {
		/** The word as the sentence reads it. */
		value: string;
		/** What the word sets, for screen readers. */
		label: string;
		open: boolean;
		disabled?: boolean;
		onToggle: () => void;
	} = $props();
</script>

<Collapsible.Root bind:open={() => open, onToggle} {disabled}>
	{#snippet child({ props })}
		<span {...props}>
			<Collapsible.Trigger aria-label={`${label}: ${value}`}>
				<span
					class="text-foreground underline decoration-foreground/30 decoration-2 underline-offset-4 transition-colors hover:decoration-primary in-disabled:text-muted-foreground in-aria-expanded:decoration-primary"
					>{value}</span
				>
			</Collapsible.Trigger>
		</span>
	{/snippet}
</Collapsible.Root>
