<script lang="ts">
	import { Button, type ButtonVariant } from '@yomi/svelte-ui/components/button';
	import * as Tooltip from '@yomi/svelte-ui/components/tooltip';
	import type { Snippet } from 'svelte';

	let {
		label,
		hint = label,
		variant = 'secondary',
		pressed,
		disabled = false,
		onclick,
		children
	}: {
		label: string;
		/** What the tooltip says, when the label alone does not explain the action. */
		hint?: string;
		variant?: ButtonVariant;
		pressed?: boolean;
		disabled?: boolean;
		onclick: (event: MouseEvent) => void;
		children: Snippet;
	} = $props();
</script>

<Tooltip.Root disableHoverableContent ignoreNonKeyboardFocus>
	<Tooltip.Trigger aria-label={label} aria-pressed={pressed} {disabled} {onclick}>
		{#snippet child({ props })}
			<Button size="icon-sm" {variant} {...props}>
				{@render children()}
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<!-- A portal would leave the extension's shadow root, and its styles with it. -->
	<Tooltip.Content portalProps={{ disabled: true }} sideOffset={4}>{hint}</Tooltip.Content>
</Tooltip.Root>
