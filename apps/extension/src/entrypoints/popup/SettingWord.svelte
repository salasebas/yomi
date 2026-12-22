<script lang="ts">
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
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
					class="group/word whitespace-nowrap text-foreground in-disabled:text-muted-foreground"
				>
					<span
						class="underline decoration-foreground/30 decoration-2 underline-offset-4 transition-colors group-hover/word:decoration-primary in-aria-expanded:decoration-primary"
						>{value}</span
					><ChevronDownIcon
						class="ms-0.5 inline size-4 text-muted-foreground transition-transform duration-200 ease-out-strong in-aria-expanded:rotate-180 motion-reduce:transition-none"
					/>
				</span>
			</Collapsible.Trigger>
		</span>
	{/snippet}
</Collapsible.Root>
