<script lang="ts">
	import type { ModelDefinition } from '@yomi/engine';
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { Progress } from '@yomi/svelte-ui/components/progress';
	import DownloadButton from './DownloadButton.svelte';
	import type { ModelDownloads } from '../downloads';
	import { formatBytes, percent } from '../format';
	import { ModelStatus } from '../model-status.svelte';

	let { model, downloads }: { model: ModelDefinition; downloads: ModelDownloads } = $props();

	const stored = new ModelStatus(
		() => model,
		() => downloads
	);
	const size = $derived(stored.size);
	const status = $derived(stored.state);
</script>

<Item.Root variant="outline" size="sm" data-model={model.id} data-status={status.kind}>
	<Item.Content>
		<Item.Title>{model.name}</Item.Title>
		<Item.Description>
			<span class="tabular-nums"
				>{status.kind === 'downloading' || status.kind === 'paused'
					? `${formatBytes(status.loaded)} of ${formatBytes(size)}`
					: formatBytes(size)}</span
			>
			· {model.license}
		</Item.Description>
		{#if status.kind === 'downloading' || status.kind === 'paused'}
			<Progress value={status.loaded} max={size} aria-label={`${model.name} download progress`} />
		{/if}
		{#if stored.error}
			<p class="text-sm text-destructive">{stored.error}</p>
		{/if}
	</Item.Content>
	<Item.Actions>
		{#if status.kind === 'downloading'}
			<Badge variant="secondary" class="min-w-12"
				><span class="tabular-nums">{percent(status.loaded, size)}%</span></Badge
			>
			<DownloadButton action="stop" name={model.name} onclick={() => stored.stop()} />
		{:else if status.kind === 'downloaded'}
			<Badge variant="secondary">Downloaded</Badge>
		{:else if status.kind === 'missing' || status.kind === 'paused'}
			<DownloadButton
				action={status.kind === 'paused' ? 'resume' : 'download'}
				name={model.name}
				onclick={() => stored.download()}
			/>
		{/if}
	</Item.Actions>
</Item.Root>
