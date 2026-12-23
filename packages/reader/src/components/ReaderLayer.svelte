<script lang="ts">
	import * as Tooltip from '@yomi/svelte-ui/components/tooltip';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import XIcon from '@lucide/svelte/icons/x';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import { Button } from '@yomi/svelte-ui/components/button';
	import type { Reader } from '../reader.svelte';
	import AreaSelector from './AreaSelector.svelte';
	import TranslationFrame from './TranslationFrame.svelte';

	let { reader }: { reader: Reader } = $props();
</script>

<Tooltip.Provider delayDuration={200}>
	{#if !reader.capturing}
		{#each reader.shown as image (image)}
			{#if image.isVisible}
				<TranslationFrame target={image} {reader} hovered={reader.hovered === image} />
			{/if}
		{/each}
		{#each reader.areas as area (area)}
			<TranslationFrame target={area} {reader} hovered={reader.hovered === area} />
		{/each}

		{#if reader.selection.kind === 'selecting'}
			<AreaSelector
				onSelect={(rect) => reader.finishSelection(rect)}
				onCancel={() => reader.cancelSelection()}
			/>
		{:else if reader.selection.kind === 'failed'}
			<div
				popover="manual"
				class="pointer-events-auto fixed inset-x-0 inset-bs-4 inset-be-auto mx-auto w-fit max-w-96 rounded-2xl border-0 bg-transparent p-0 text-foreground shadow-md"
				{@attach (node) => node.showPopover()}
			>
				<Alert.Root variant="destructive">
					<CircleAlertIcon />
					<Alert.Title>Could not capture the tab</Alert.Title>
					<Alert.Description>{reader.selection.message}</Alert.Description>
					<Alert.Action>
						<Button
							size="icon-sm"
							variant="ghost"
							aria-label="Dismiss"
							onclick={() => reader.cancelSelection()}
						>
							<XIcon />
						</Button>
					</Alert.Action>
				</Alert.Root>
			</div>
		{/if}
	{/if}
</Tooltip.Provider>
