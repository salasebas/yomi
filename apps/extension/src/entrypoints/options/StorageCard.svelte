<script lang="ts">
	import {
		clearCachedPages,
		clearSeriesContexts,
		countCachedPages,
		detectExecutionProvider,
		DETECTOR,
		INPAINTER,
		LOCAL_MODELS,
		SOURCE_LANGUAGES,
		textReader,
		type ModelDefinition
	} from '@yomi/engine';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { ModelRow, type ModelDownloads } from '@yomi/reader';

	let { downloads }: { downloads: ModelDownloads } = $props();

	let pages = $state<number | undefined>();
	let models = $state<ModelDefinition[]>([]);

	void detectExecutionProvider().then(
		(provider) =>
			(models = [
				DETECTOR,
				...SOURCE_LANGUAGES.map((language) => textReader(language, provider)),
				INPAINTER,
				...LOCAL_MODELS
			])
	);

	async function refresh(): Promise<void> {
		pages = await countCachedPages();
	}

	void refresh();

	async function clear(): Promise<void> {
		await Promise.all([clearCachedPages(), clearSeriesContexts()]);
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
							: `${pages} ${pages === 1 ? 'page' : 'pages'}, with the story so far of each series`}
					</Item.Description>
				</Item.Content>
				<Item.Actions>
					<Button variant="outline" size="sm" disabled={!pages} onclick={clear}>Clear</Button>
				</Item.Actions>
			</Item.Root>
		</Item.Group>
	</Card.Content>
</Card.Root>
