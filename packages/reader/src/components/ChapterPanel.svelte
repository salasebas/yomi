<script lang="ts">
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import XIcon from '@lucide/svelte/icons/x';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import { Progress } from '@yomi/svelte-ui/components/progress';
	import {
		chapterProgressFraction,
		chapterProgressLabel,
		chapterResultLabel,
		isFixedInSettings
	} from '../labels';
	import type { Reader } from '../reader.svelte';

	let { reader }: { reader: Reader } = $props();

	const status = $derived(reader.chapter);
</script>

{#if status.kind !== 'idle'}
	<div
		popover="manual"
		class="pointer-events-auto fixed inset-auto inset-e-4 inset-be-4 m-0 w-80 max-w-full overflow-visible border-0 bg-transparent p-0 text-inherit"
		data-yomi-chapter={status.kind}
		{@attach (panel) => panel.showPopover()}
	>
		{#if status.kind === 'failed'}
			<div class="flex flex-col items-end gap-2 drop-shadow-md">
				<Alert.Root variant="destructive">
					<CircleAlertIcon />
					<Alert.Title>Could not prepare the chapter</Alert.Title>
					<Alert.Description>{status.error.message}</Alert.Description>
				</Alert.Root>
				<div class="flex gap-1">
					{#if isFixedInSettings(status.error.code)}
						<Button size="sm" variant="secondary" onclick={() => reader.openSettings()}>
							<SettingsIcon />
							Settings
						</Button>
					{/if}
					<Button size="sm" variant="secondary" onclick={() => reader.closeChapter()}>Close</Button>
				</div>
			</div>
		{:else}
			<Card.Root size="sm">
				<Card.Header>
					<Card.Title>
						{status.kind === 'working' ? 'Preparing this chapter' : 'Chapter prepared'}
					</Card.Title>
					<Card.Description role="status">
						<span class="tabular-nums">
							{status.kind === 'working'
								? chapterProgressLabel(status.progress)
								: chapterResultLabel(status.result)}
						</span>
					</Card.Description>
					{#if status.kind === 'done'}
						<Card.Action>
							<Button
								variant="ghost"
								size="icon-sm"
								aria-label="Close"
								onclick={() => reader.closeChapter()}
							>
								<XIcon />
							</Button>
						</Card.Action>
					{/if}
				</Card.Header>
				{#if status.kind === 'working'}
					{@const fraction = chapterProgressFraction(status.progress)}
					<Card.Content>
						<Progress
							value={fraction === undefined ? null : fraction * 100}
							aria-label="Preparation progress"
						/>
					</Card.Content>
					<Card.Footer class="justify-end">
						<Button size="sm" variant="secondary" onclick={() => reader.closeChapter()}>
							Cancel
						</Button>
					</Card.Footer>
				{/if}
			</Card.Root>
		{/if}
	</div>
{/if}
