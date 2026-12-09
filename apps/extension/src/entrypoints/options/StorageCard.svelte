<script lang="ts">
	import {
		detectExecutionProvider,
		LOCAL_MODELS,
		pipelineModels,
		type ModelDefinition
	} from '@yomi/engine';
	import * as AlertDialog from '@yomi/svelte-ui/components/alert-dialog';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { formatBytes, ModelRow, type ModelDownloads } from '@yomi/reader';
	import type { SavedTranslations } from './saved-translations.svelte';

	let { downloads, saved }: { downloads: ModelDownloads; saved: SavedTranslations } = $props();

	let models = $state<ModelDefinition[]>([]);

	void detectExecutionProvider().then(
		(provider) => (models = [...pipelineModels(provider), ...LOCAL_MODELS])
	);

	const counts = new Intl.NumberFormat();

	function pagesLabel(pages: number): string {
		return `${counts.format(pages)} ${pages === 1 ? 'page' : 'pages'}`;
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>Models and storage</Card.Title>
		<Card.Description>
			Each model is pinned to a Hugging Face commit and checked against its SHA-256 before use.
			Deleted models download again when Yomi needs them.
		</Card.Description>
	</Card.Header>
	<Card.Content>
		<Item.Group>
			{#each models as model (model.id)}
				<ModelRow {model} {downloads} removable />
			{/each}
			<Item.Root variant="outline" size="sm">
				<Item.Content>
					<Item.Title>Saved translations</Item.Title>
					<Item.Description>
						{#if saved.pages === undefined}
							Counting…
						{:else}
							{#if saved.bytes !== undefined}
								<span class="tabular-nums">{formatBytes(saved.bytes)}</span> ·
							{/if}
							{pagesLabel(saved.pages)}, with the story so far of each series
						{/if}
					</Item.Description>
				</Item.Content>
				<Item.Actions>
					<AlertDialog.Root>
						<AlertDialog.Trigger disabled={!saved.pages}>
							{#snippet child({ props })}
								<Button {...props} variant="outline" size="sm">Clear</Button>
							{/snippet}
						</AlertDialog.Trigger>
						<AlertDialog.Content size="sm">
							<AlertDialog.Header>
								<AlertDialog.Title>Clear saved translations?</AlertDialog.Title>
								<AlertDialog.Description>
									Yomi forgets {pagesLabel(saved.pages ?? 0)}, their history and the story so far of
									each series. Pages translate again when you open them.
								</AlertDialog.Description>
							</AlertDialog.Header>
							<AlertDialog.Footer>
								<AlertDialog.Cancel variant="secondary">Cancel</AlertDialog.Cancel>
								<AlertDialog.Action variant="destructive" onclick={() => saved.clear()}
									>Clear</AlertDialog.Action
								>
							</AlertDialog.Footer>
						</AlertDialog.Content>
					</AlertDialog.Root>
				</Item.Actions>
			</Item.Root>
		</Item.Group>
	</Card.Content>
</Card.Root>
