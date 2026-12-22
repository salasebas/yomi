<script lang="ts">
	import type { ModelDefinition } from '@yomi/engine';
	import { formatBytes, ModelStatus, percent, type ModelDownloads } from '@yomi/reader';
	import type { Snippet } from 'svelte';
	import SetupStep, { type Setup } from './SetupStep.svelte';

	let {
		model,
		downloads,
		children
	}: { model: ModelDefinition; downloads: ModelDownloads; children: Snippet } = $props();

	const status = new ModelStatus(
		() => model,
		() => downloads
	);

	const setup = $derived.by((): Setup => {
		const { state, size } = status;
		switch (state.kind) {
			case 'checking':
			case 'downloaded':
				return { kind: 'ready' };
			case 'downloading':
				return {
					kind: 'running',
					name: model.name,
					percent: percent(state.loaded, size),
					cancel: () => status.stop()
				};
			case 'paused':
				return {
					kind: 'needed',
					label: `Resume ${model.name}`,
					note: `${formatBytes(state.loaded)} of ${formatBytes(size)} downloaded.`,
					start: () => void status.download()
				};
			case 'missing':
				return {
					kind: 'needed',
					label: `Download ${model.name}`,
					note: `${formatBytes(size)}, once. Then it works offline.`,
					start: () => void status.download()
				};
		}
	});
</script>

<SetupStep {setup} error={status.error} {children} />
