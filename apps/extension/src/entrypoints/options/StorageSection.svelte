<script lang="ts">
	import {
		detectExecutionProvider,
		LOCAL_MODELS,
		pipelineModels,
		type ModelDefinition
	} from '@yomi/engine';
	import { formatBytes, type ModelDownloads } from '@yomi/reader';
	import ConfirmButton from './ConfirmButton.svelte';
	import { pagesLabel, type SavedTranslations } from './saved-translations.svelte';
	import SettingRow from './SettingRow.svelte';
	import StoredModel from './StoredModel.svelte';

	let { downloads, saved }: { downloads: ModelDownloads; saved: SavedTranslations } = $props();

	let models = $state<ModelDefinition[]>([]);

	void detectExecutionProvider().then(
		(provider) => (models = [...pipelineModels(provider), ...LOCAL_MODELS])
	);

	const savedDetails = $derived.by(() => {
		if (saved.pages === undefined) return 'Counting…';
		const pages = pagesLabel(saved.pages);
		return saved.bytes === undefined ? pages : `${formatBytes(saved.bytes)} · ${pages}`;
	});
</script>

<div class="rounded-2xl border bg-card">
	<SettingRow title="Saved translations" description={savedDetails}>
		<ConfirmButton
			action="Clear"
			label="Clear saved translations"
			question="Clear saved translations?"
			consequence="Deletes every translated page and the story so far of each series. Pages translate again when you open them."
			disabled={!saved.pages}
			onconfirm={() => saved.clear()}
		/>
	</SettingRow>
</div>

<section class="flex flex-col gap-3">
	<div class="flex flex-col gap-1 text-sm">
		<h2 class="font-medium">Models</h2>
		<p class="text-muted-foreground">Deleted models download again when needed.</p>
	</div>
	<div class="divide-y rounded-2xl border bg-card">
		{#each models as model (model.id)}
			<StoredModel {model} {downloads} />
		{/each}
	</div>
</section>
