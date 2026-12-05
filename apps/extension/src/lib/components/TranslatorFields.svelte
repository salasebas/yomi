<script lang="ts">
	import {
		detectExecutionProvider,
		findLocalModel,
		isTargetLanguage,
		LANGUAGE_NAMES,
		TARGET_LANGUAGES
	} from '@yomi/engine';
	import * as Field from '@yomi/svelte-ui/components/field';
	import * as NativeSelect from '@yomi/svelte-ui/components/native-select';
	import type { ModelDownloads } from '../model-downloads.svelte';
	import type { SettingsState } from '../settings-state.svelte';
	import { isTranslatorKind, TRANSLATOR_NAMES, TRANSLATORS } from '../settings';
	import ChromeLanguagePack from './ChromeLanguagePack.svelte';
	import ModelRow from './ModelRow.svelte';

	let { settings, downloads }: { settings: SettingsState; downloads: ModelDownloads } = $props();

	const current = $derived(settings.current);
	const localModel = $derived(findLocalModel(current.localModel));

	let webGpu = $state<boolean | undefined>();
	void detectExecutionProvider().then((provider) => (webGpu = provider === 'webgpu'));

	function setTarget(value: string): void {
		if (isTargetLanguage(value)) void settings.update({ targetLanguage: value });
	}

	function setTranslator(value: string): void {
		if (isTranslatorKind(value)) void settings.update({ translator: value });
	}
</script>

<Field.Field>
	<Field.Label for="yomi-target-language">Translate into</Field.Label>
	<NativeSelect.Root
		id="yomi-target-language"
		class="w-full"
		bind:value={() => current.targetLanguage, setTarget}
	>
		{#each TARGET_LANGUAGES as language (language)}
			<NativeSelect.Option value={language}>{LANGUAGE_NAMES[language]}</NativeSelect.Option>
		{/each}
	</NativeSelect.Root>
</Field.Field>

<Field.Field>
	<Field.Label for="yomi-translator">Translator</Field.Label>
	<NativeSelect.Root
		id="yomi-translator"
		class="w-full"
		bind:value={() => current.translator, setTranslator}
	>
		{#each TRANSLATORS as kind (kind)}
			<NativeSelect.Option value={kind} disabled={kind === 'local' && webGpu === false}>
				{TRANSLATOR_NAMES[kind]}
			</NativeSelect.Option>
		{/each}
	</NativeSelect.Root>
	{#if current.translator === 'chrome'}
		<Field.Description>Built into Chrome. Translates each bubble on its own.</Field.Description>
	{:else}
		<Field.Description
			>Runs on your GPU and reads the whole page, so names and tone stay consistent.</Field.Description
		>
	{/if}
	{#if webGpu === false}
		<Field.Description
			>This device has no WebGPU, so the local model is not available.</Field.Description
		>
	{/if}
</Field.Field>

{#if current.translator === 'chrome'}
	<ChromeLanguagePack target={current.targetLanguage} />
{:else if localModel}
	<ModelRow model={localModel} {downloads} />
{/if}
