<script lang="ts">
	import {
		clearCachedPages,
		clearChapterContexts,
		clearSeriesContexts,
		countCachedPages,
		countPreparedChapters,
		detectExecutionProvider,
		LOCAL_MODELS,
		pipelineModels,
		type ModelDefinition
	} from '@yomi/engine';
	import * as AlertDialog from '@yomi/svelte-ui/components/alert-dialog';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { ModelRow, type ModelDownloads } from '@yomi/reader';

	let { downloads }: { downloads: ModelDownloads } = $props();

	let chapters = $state(0);
	let pages = $state<number | undefined>();
	let models = $state<ModelDefinition[]>([]);

	void detectExecutionProvider().then(
		(provider) => (models = [...pipelineModels(provider), ...LOCAL_MODELS])
	);

	async function refresh(): Promise<void> {
		[pages, chapters] = await Promise.all([countCachedPages(), countPreparedChapters()]);
	}

	void refresh();

	async function clear(): Promise<void> {
		await Promise.all([clearCachedPages(), clearSeriesContexts(), clearChapterContexts()]);
		await refresh();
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
						{pages === undefined
							? 'Counting…'
							: `${pages} ${pages === 1 ? 'page' : 'pages'}, including series context, and ${chapters} prepared ${chapters === 1 ? 'chapter' : 'chapters'}`}
					</Item.Description>
				</Item.Content>
				<Item.Actions>
					<AlertDialog.Root>
						<AlertDialog.Trigger disabled={!pages && !chapters}>
							{#snippet child({ props })}
								<Button {...props} variant="outline" size="sm">Clear</Button>
							{/snippet}
						</AlertDialog.Trigger>
						<AlertDialog.Content size="sm">
							<AlertDialog.Header>
								<AlertDialog.Title>Clear saved translations?</AlertDialog.Title>
								<AlertDialog.Description>
									Yomi forgets {pages}
									{pages === 1 ? 'page' : 'pages'}, the story so far of each series and the notes of
									prepared chapters. Pages translate again when you open them.
								</AlertDialog.Description>
							</AlertDialog.Header>
							<AlertDialog.Footer>
								<AlertDialog.Cancel variant="secondary">Cancel</AlertDialog.Cancel>
								<AlertDialog.Action variant="destructive" onclick={clear}>Clear</AlertDialog.Action>
							</AlertDialog.Footer>
						</AlertDialog.Content>
					</AlertDialog.Root>
				</Item.Actions>
			</Item.Root>
		</Item.Group>
	</Card.Content>
</Card.Root>
