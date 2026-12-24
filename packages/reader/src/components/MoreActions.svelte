<script lang="ts" module>
	import type { Component } from 'svelte';

	export interface Action {
		readonly label: string;
		readonly icon: Component;
		readonly pressed?: boolean;
		readonly busy?: boolean;
		readonly run: () => void;
	}
</script>

<script lang="ts">
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as DropdownMenu from '@yomi/svelte-ui/components/dropdown-menu';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';

	let {
		actions,
		open = $bindable(false)
	}: {
		actions: readonly Action[];
		open?: boolean;
	} = $props();

	const busy = $derived(actions.find((action) => action.busy));
	const label = $derived(busy ? `${busy.label} in progress` : 'More actions');

	/** Whether the event being dispatched is the user's: the menu selects with an untrusted click of its own. */
	let userActing = false;

	function begin(event: Event): void {
		userActing ||= event.isTrusted;
	}

	function end(): void {
		userActing = false;
	}

	$effect(() => () => (open = false));
</script>

<div class="relative">
	<DropdownMenu.Root bind:open>
		<DropdownMenu.Trigger disabled={busy !== undefined}>
			{#snippet child({ props })}
				<Button {...props} size="icon-sm" variant="secondary" aria-label={label} title={label}>
					{#if busy}
						<Spinner aria-hidden="true" />
					{:else}
						<EllipsisIcon />
					{/if}
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content
			align="end"
			preventScroll={false}
			portalProps={{ disabled: true }}
			onpointerupcapture={begin}
			onkeydowncapture={begin}
			onclickcapture={begin}
			onpointerup={end}
			onkeydown={end}
			onclick={end}
		>
			<DropdownMenu.Group>
				{#each actions as action (action.label)}
					<DropdownMenu.Item onSelect={() => userActing && action.run()}>
						<action.icon />
						{action.label}
					</DropdownMenu.Item>
				{/each}
			</DropdownMenu.Group>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</div>
