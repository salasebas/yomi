<script lang="ts">
	import {
		deleteModel,
		downloadedBytes,
		modelSize,
		type DownloadProgress,
		type ModelDefinition
	} from '@yomi/engine';
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { Progress } from '@yomi/svelte-ui/components/progress';
	import { formatBytes, percent } from '../format';
	import { downloadInOffscreen } from '../model-downloads';

	let { model, removable = false }: { model: ModelDefinition; removable?: boolean } = $props();

	const size = $derived(modelSize(model));
	let downloaded = $state<number | undefined>();
	let progress = $state<DownloadProgress | undefined>();
	let error = $state<string | undefined>();

	async function refresh(): Promise<void> {
		downloaded = await downloadedBytes(model);
	}

	$effect(() => {
		void refresh();
	});

	async function download(): Promise<void> {
		error = undefined;
		progress = { loaded: downloaded ?? 0, total: size };
		try {
			await downloadInOffscreen(model.id, (next) => (progress = next));
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			progress = undefined;
			await refresh();
		}
	}

	async function remove(): Promise<void> {
		await deleteModel(model);
		await refresh();
	}
</script>

<Item.Root variant="outline" size="sm" data-model={model.id}>
	<Item.Content>
		<Item.Title>{model.name}</Item.Title>
		<Item.Description>{formatBytes(size)} · {model.license}</Item.Description>
		{#if progress}
			<Progress value={progress.loaded} max={progress.total} aria-label="Download progress" />
		{/if}
		{#if error}
			<p class="text-sm text-destructive">{error}</p>
		{/if}
	</Item.Content>
	<Item.Actions>
		{#if progress}
			<Badge variant="secondary">{percent(progress.loaded, progress.total)}%</Badge>
		{:else if downloaded === size}
			<Badge variant="secondary">Downloaded</Badge>
			{#if removable}
				<Button variant="ghost" size="sm" onclick={remove}>Delete</Button>
			{/if}
		{:else if downloaded !== undefined}
			<Button variant="outline" size="sm" onclick={download}
				>{downloaded > 0 ? 'Resume' : 'Download'}</Button
			>
		{/if}
	</Item.Actions>
</Item.Root>
