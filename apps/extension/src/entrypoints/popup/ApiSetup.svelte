<script lang="ts">
	import { API_PROVIDER_NAMES, missingApiSetting, type ApiConnection } from '@yomi/engine';
	import { onMount, type Snippet } from 'svelte';
	import { watchApiConnection } from '@/lib/api-connection';
	import SetupStep, { type Setup } from './SetupStep.svelte';

	let { openSettings, children }: { openSettings: () => void; children: Snippet } = $props();

	let connection = $state.raw<ApiConnection>();
	onMount(() => watchApiConnection((value) => (connection = value)));

	const setup = $derived.by((): Setup => {
		const missing = connection && missingApiSetting(connection);
		if (!connection || !missing) return { kind: 'ready' };
		return {
			kind: 'needed',
			label: `Add your ${missing}`,
			note: `Yomi sends ${API_PROVIDER_NAMES[connection.provider]} the text of the bubbles, never the images.`,
			start: openSettings
		};
	});
</script>

<SetupStep {setup} {children} />
