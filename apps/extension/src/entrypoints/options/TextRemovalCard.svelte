<script lang="ts">
	import { isTextRemoval, TEXT_REMOVALS, TEXT_SEGMENTER } from '@yomi/engine';
	import { ModelRow, type ModelDownloads } from '@yomi/reader';
	import { TEXT_REMOVAL_DESCRIPTIONS, TEXT_REMOVAL_NAMES } from '@yomi/reader/job';
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Field from '@yomi/svelte-ui/components/field';
	import PlatformSelect from '@/lib/components/PlatformSelect.svelte';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let { settings, downloads }: { settings: SettingsState; downloads: ModelDownloads } = $props();

	const removal = $derived(settings.current.textRemoval);

	const options = TEXT_REMOVALS.map((value) => ({
		value,
		label: TEXT_REMOVAL_NAMES[value],
		disabled: false
	}));

	function setRemoval(value: string): void {
		if (isTextRemoval(value)) void settings.update({ textRemoval: value });
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>Text removal</Card.Title>
		<Card.Description
			>How Yomi erases the Japanese text before it writes the translation.</Card.Description
		>
	</Card.Header>
	<Card.Content>
		<Field.Group>
			<Field.Field>
				<Field.Label for="yomi-text-removal">Method</Field.Label>
				<PlatformSelect id="yomi-text-removal" {options} bind:value={() => removal, setRemoval} />
				<Field.Description>{TEXT_REMOVAL_DESCRIPTIONS[removal]}</Field.Description>
			</Field.Field>
			{#if removal === 'text-mask'}
				<ModelRow model={TEXT_SEGMENTER} {downloads} />
			{/if}
		</Field.Group>
	</Card.Content>
</Card.Root>
