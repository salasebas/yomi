<script lang="ts">
	import { deleteModel, type ModelDefinition } from '@yomi/engine';
	import { formatBytes, ModelStatus, type ModelDownloads } from '@yomi/reader';
	import { modelSetup } from '@/lib/translator-setups.svelte';
	import ConfirmButton from './ConfirmButton.svelte';
	import SettingRow from './SettingRow.svelte';
	import SetupControl from './SetupControl.svelte';

	let { model, downloads }: { model: ModelDefinition; downloads: ModelDownloads } = $props();

	const status = new ModelStatus(
		() => model,
		() => downloads
	);
	const setup = $derived(modelSetup(status, model.name));
	const size = $derived(formatBytes(status.size));

	async function remove(): Promise<void> {
		await deleteModel(model);
		await status.count();
	}
</script>

<div data-model={model.id} data-status={status.state.kind}>
	<SettingRow title={model.name} description={`${size} · ${model.license}`} error={status.error}>
		{#if setup.kind === 'ready'}
			<ConfirmButton
				action="Delete"
				label="Delete {model.name}"
				question="Delete this model?"
				consequence={`${model.name} takes ${size}. Yomi downloads it again the next time it needs it.`}
				onconfirm={remove}
			/>
		{:else}
			<SetupControl {setup} />
		{/if}
	</SettingRow>
</div>
