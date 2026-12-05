<script lang="ts">
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
	import { isTargetLanguage, LANGUAGE_NAMES, TARGET_LANGUAGES } from '@yomi/engine';
	import { ChromeLanguagePack, type ReaderSettings } from '@yomi/reader';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import * as Field from '@yomi/svelte-ui/components/field';
	import * as Select from '@yomi/svelte-ui/components/select';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import { onMount, untrack } from 'svelte';
	import { startInPageReader, type InPageSession } from '../../playground/in-page';
	import { loadPreferences, savePreferences } from '../../playground/in-page-preferences';

	let { onShowSettings }: { onShowSettings: () => void } = $props();

	const initial = loadPreferences();
	let targetLanguage = $state(initial.targetLanguage);
	let autoTranslate = $state(initial.autoTranslate);
	let session = $state.raw<InPageSession>();
	let extensionActive = $state(false);

	const settings: ReaderSettings = $derived({
		targetLanguage,
		translator: 'chrome',
		localModel: '',
		autoTranslate
	});

	onMount(() => {
		extensionActive = document.querySelector('yomi-reader') !== null;
		const started = startInPageReader(
			untrack(() => settings),
			onShowSettings
		);
		session = started;
		return () => started.stop();
	});

	$effect(() => {
		const next = settings;
		const reader = session?.reader;
		untrack(() => reader?.updateSettings(next));
		savePreferences({ targetLanguage, autoTranslate });
	});

	function setTarget(value: string): void {
		if (isTargetLanguage(value)) targetLanguage = value;
	}
</script>

<div class="flex flex-col gap-6">
	{#if extensionActive}
		<Alert.Root>
			<TriangleAlertIcon />
			<Alert.Title>The extension also runs on this page</Alert.Title>
			<Alert.Description>
				Each page shows two Translate buttons. Turn off the extension in chrome://extensions, or
				this switch.
			</Alert.Description>
		</Alert.Root>
	{/if}

	<div class="grid grid-steps items-start gap-6">
		<Field.Field>
			<Field.Label for="in-page-language">Translate into</Field.Label>
			<Select.Root type="single" bind:value={() => targetLanguage, setTarget}>
				<Select.Trigger id="in-page-language" class="w-full">
					{LANGUAGE_NAMES[targetLanguage]}
				</Select.Trigger>
				<Select.Content>
					<Select.Group>
						{#each TARGET_LANGUAGES as language (language)}
							<Select.Item value={language} label={LANGUAGE_NAMES[language]} />
						{/each}
					</Select.Group>
				</Select.Content>
			</Select.Root>
			<Field.Description>
				With Chrome's built-in translator. The local model runs only in the extension for now.
			</Field.Description>
		</Field.Field>

		<ChromeLanguagePack target={targetLanguage} />

		<Field.Field orientation="horizontal">
			<Field.Content>
				<Field.Label for="in-page-auto">Translate as I scroll</Field.Label>
				<Field.Description>Each page translates when it enters the viewport.</Field.Description>
			</Field.Content>
			<Switch id="in-page-auto" bind:checked={autoTranslate} />
		</Field.Field>
	</div>

	<Field.Description>
		Models download into this site's storage, apart from the extension's. Without cross-origin
		isolation the WASM models run on one thread, so a page takes longer than in the extension, and
		images from another origin need the extension.
	</Field.Description>
</div>
