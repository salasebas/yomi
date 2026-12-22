<script lang="ts">
	import {
		detectExecutionProvider,
		findLocalModel,
		isTargetLanguage,
		LANGUAGE_NAMES,
		TARGET_LANGUAGES
	} from '@yomi/engine';
	import { ChromeLanguagePack, ModelRow, type ModelDownloads } from '@yomi/reader';
	import { isTranslatorKind, TRANSLATOR_NAMES, TRANSLATORS } from '@yomi/reader/job';
	import * as Field from '@yomi/svelte-ui/components/field';
	import type { SettingsState } from '../settings-state.svelte';
	import { NO_WEBGPU, TRANSLATOR_DESCRIPTIONS } from '../translator-descriptions';
	import ApiTranslatorFields from './ApiTranslatorFields.svelte';
	import PlatformSelect from './PlatformSelect.svelte';

	let { settings, downloads }: { settings: SettingsState; downloads: ModelDownloads } = $props();

	const current = $derived(settings.current);
	const localModel = $derived(findLocalModel(current.localModel));

	let webGpu = $state<boolean | undefined>();
	let nanoDownloading = $state(false);
	let languagePackDownloading = $state(false);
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
		disabled={languagePackDownloading || nanoDownloading}
		bind:value={() => current.targetLanguage, setTarget}
	/>
</Field.Field>

<Field.Field>
	<Field.Label for="yomi-translator">Translator</Field.Label>
	<PlatformSelect
		id="yomi-translator"
		options={translatorOptions}
		disabled={languagePackDownloading || nanoDownloading}
		bind:value={() => current.translator, setTranslator}
	/>
	<Field.Description>{TRANSLATOR_DESCRIPTIONS[current.translator]}</Field.Description>
	{#if webGpu === false}
		<Field.Description>{NO_WEBGPU}</Field.Description>
	{/if}
</Field.Field>

{#if current.translator === 'nano'}
	<ChromeLanguagePack
		kind="nano"
		target={current.targetLanguage}
		bind:downloading={nanoDownloading}
	/>
{/if}
{#if current.translator === 'chrome' || current.translator === 'nano'}
	<ChromeLanguagePack
		kind={current.translator === 'nano' ? 'fallback' : 'language'}
		target={current.targetLanguage}
		bind:downloading={languagePackDownloading}
	/>
{:else if current.translator === 'api'}
	<ApiTranslatorFields />
{:else if localModel}
	<ModelRow model={localModel} {downloads} />
{/if}
