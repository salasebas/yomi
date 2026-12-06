<script lang="ts">
	import {
		detectExecutionProvider,
		findLocalModel,
		isTargetLanguage,
		LANGUAGE_NAMES,
		TARGET_LANGUAGES,
		type SourceLanguage
	} from '@yomi/engine';
	import { ChromeLanguagePack, ModelRow, type ModelDownloads } from '@yomi/reader';
	import { isTranslatorKind, TRANSLATOR_NAMES, TRANSLATORS } from '@yomi/reader/job';
	import * as Field from '@yomi/svelte-ui/components/field';
	import type { SettingsState } from '../settings-state.svelte';
	import PlatformSelect from './PlatformSelect.svelte';

	let {
		settings,
		downloads,
		sources
	}: {
		settings: SettingsState;
		downloads: ModelDownloads;
		/** The languages to translate from, each with a row for Chrome's language pack. */
		sources: readonly SourceLanguage[];
	} = $props();

	const current = $derived(settings.current);
	const localModel = $derived(findLocalModel(current.localModel));

	let webGpu = $state<boolean | undefined>();
	void detectExecutionProvider().then((provider) => (webGpu = provider === 'webgpu'));

	function setTarget(value: string): void {
		if (isTargetLanguage(value)) void settings.update({ targetLanguage: value });
	}

	const languageOptions = TARGET_LANGUAGES.map((language) => ({
		value: language,
		label: LANGUAGE_NAMES[language],
		disabled: false
	}));

	const translatorOptions = $derived(
		TRANSLATORS.map((kind) => ({
			value: kind,
			label: TRANSLATOR_NAMES[kind],
			disabled: kind === 'local' && webGpu === false
		}))
	);

	function setTranslator(value: string): void {
		if (isTranslatorKind(value)) void settings.update({ translator: value });
	}
</script>

<Field.Field>
	<Field.Label for="yomi-target-language">Translate into</Field.Label>
	<PlatformSelect
		id="yomi-target-language"
		options={languageOptions}
		bind:value={() => current.targetLanguage, setTarget}
	/>
</Field.Field>

<Field.Field>
	<Field.Label for="yomi-translator">Translator</Field.Label>
	<PlatformSelect
		id="yomi-translator"
		options={translatorOptions}
		bind:value={() => current.translator, setTranslator}
	/>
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
	{#each sources as source (source)}
		<ChromeLanguagePack {source} target={current.targetLanguage} />
	{/each}
{:else if localModel}
	<ModelRow model={localModel} {downloads} />
{/if}
