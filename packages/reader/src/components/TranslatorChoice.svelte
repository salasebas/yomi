<script lang="ts">
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import { detectExecutionProvider } from '@yomi/engine';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { TRANSLATOR_NAMES, type TranslatorKind } from '../job';

	let {
		translators,
		reason,
		onChoose
	}: {
		/** The translators the app offers, including the one that is missing. */
		translators: readonly TranslatorKind[];
		/** Why the chosen translator cannot run. */
		reason: string;
		onChoose: (translator: TranslatorKind) => void;
	} = $props();

	let webGpu = $state<boolean | undefined>();
	void detectExecutionProvider().then((provider) => (webGpu = provider === 'webgpu'));

	const choices = $derived(
		webGpu === undefined
			? undefined
			: translators.filter((kind) => kind !== 'chrome' && (kind !== 'local' || webGpu))
	);
</script>

{#if choices && choices.length > 0}
	<Alert.Root>
		<LanguagesIcon />
		<Alert.Title>Choose a translator</Alert.Title>
		<Alert.Description>{reason} Pick another one to set it up.</Alert.Description>
	</Alert.Root>
	<div class="flex flex-wrap justify-end gap-1">
		{#each choices as kind (kind)}
			<Button size="sm" variant="secondary" onclick={(event) => event.isTrusted && onChoose(kind)}>
				{TRANSLATOR_NAMES[kind]}
			</Button>
		{/each}
	</div>
{:else if choices}
	<Alert.Root variant="destructive">
		<CircleAlertIcon />
		<Alert.Title>Could not translate</Alert.Title>
		<Alert.Description
			>{reason} This browser has no other translator Yomi can use.</Alert.Description
		>
	</Alert.Root>
{/if}
