<script lang="ts">
	import { deleteModel, downloadedBytes, modelSize, type ModelDefinition } from '@yomi/engine';
	import * as AlertDialog from '@yomi/svelte-ui/components/alert-dialog';
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { Progress } from '@yomi/svelte-ui/components/progress';
	import DownloadButton from './DownloadButton.svelte';
	import type { ModelDownloads } from '../downloads';
	import { formatBytes, percent } from '../format';

	let {
		model,
		downloads,
		removable = false
	}: { model: ModelDefinition; downloads: ModelDownloads; removable?: boolean } = $props();

	type Status =
		| { readonly kind: 'checking' }
		| { readonly kind: 'missing' }
		| { readonly kind: 'paused'; readonly loaded: number }
		| { readonly kind: 'downloading'; readonly loaded: number }
		| { readonly kind: 'downloaded' };

	const size = $derived(modelSize(model));
	const progress = $derived(downloads.progress(model.id));
	const error = $derived(downloads.error(model.id));
	let stored = $state<number | undefined>();

	const status = $derived.by((): Status => {
		if (progress) return { kind: 'downloading', loaded: progress.loaded };
		if (stored === undefined) return { kind: 'checking' };
		if (stored >= size) return { kind: 'downloaded' };
		return stored > 0 ? { kind: 'paused', loaded: stored } : { kind: 'missing' };
	});

	async function countStored(): Promise<void> {
		const counted = model;
		const bytes = await downloadedBytes(counted);
		if (counted === model) stored = bytes;
	}

	$effect(() => {
		if (!progress) void countStored();
	});

	async function remove(): Promise<void> {
		await deleteModel(model);
		await countStored();
	}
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
		{#if error}
			<p class="text-sm text-destructive">{error}</p>
		{/if}
	</Item.Content>
	<Item.Actions>
		{#if status.kind === 'downloading'}
			<Badge variant="secondary" class="min-w-12"
				><span class="tabular-nums">{percent(status.loaded, size)}%</span></Badge
			>
			<DownloadButton action="stop" name={model.name} onclick={() => downloads.stop(model.id)} />
		{:else if status.kind === 'downloaded'}
			<Badge variant="secondary">Downloaded</Badge>
			{#if removable}
				<AlertDialog.Root>
					<AlertDialog.Trigger>
						{#snippet child({ props })}
							<Button {...props} variant="ghost" size="sm">Delete</Button>
						{/snippet}
					</AlertDialog.Trigger>
					<AlertDialog.Content size="sm">
						<AlertDialog.Header>
							<AlertDialog.Title>Delete this model?</AlertDialog.Title>
							<AlertDialog.Description>
								{model.name} takes {formatBytes(size)}. Yomi downloads it again the next time it
								needs it.
							</AlertDialog.Description>
						</AlertDialog.Header>
						<AlertDialog.Footer>
							<AlertDialog.Cancel variant="secondary">Cancel</AlertDialog.Cancel>
							<AlertDialog.Action variant="destructive" onclick={remove}>Delete</AlertDialog.Action>
						</AlertDialog.Footer>
					</AlertDialog.Content>
				</AlertDialog.Root>
			{/if}
		{:else if status.kind === 'missing' || status.kind === 'paused'}
			<DownloadButton
				action={status.kind === 'paused' ? 'resume' : 'download'}
				name={model.name}
				onclick={() => downloads.download(model.id, { loaded: stored ?? 0, total: size })}
			/>
		{/if}
	</Item.Actions>
</Item.Root>
