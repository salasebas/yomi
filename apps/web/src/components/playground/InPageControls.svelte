<script lang="ts">
	import CropIcon from '@lucide/svelte/icons/crop';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
	import {
		detectExecutionProvider,
		isTargetLanguage,
		LANGUAGE_NAMES,
		LOCAL_MODELS,
		TARGET_LANGUAGES
	} from '@yomi/engine';
	import {
		ChromeLanguagePack,
		COMMAND_SHORTCUTS,
		GlossaryEditor,
		LetteringFields,
		ModelRow,
		ShortcutList,
		TranslationNotesFields,
		type ReaderSettings
	} from '@yomi/reader';
	import { TRANSLATOR_NAMES, type TranslatorKind } from '@yomi/reader/job';
	import * as Accordion from '@yomi/svelte-ui/components/accordion';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Field from '@yomi/svelte-ui/components/field';
	import * as Select from '@yomi/svelte-ui/components/select';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import { onMount, untrack } from 'svelte';
	import { startInPageReader, type InPageSession } from '../../playground/in-page';
	import { inPageDownloads } from '../../playground/in-page-downloads';
	import {
		loadPreferences,
		PLAYGROUND_TRANSLATORS,
		savePreferences,
		watchPreferences,
		type Preferences
	} from '../../playground/in-page-preferences';
	import { letteringFontUrl } from '../../playground/lettering-fonts';
	import { shortcutKeys } from '../../playground/shortcuts';

	let { onShowSettings }: { onShowSettings: () => void } = $props();

	const localModel = LOCAL_MODELS[0];
	let preferences = $state.raw(loadPreferences());
	let session = $state.raw<InPageSession>();
	let extensionActive = $state(false);
	let webGpu = $state<boolean | undefined>();
	let languagePackDownloading = $state(false);

	const settings: ReaderSettings = $derived({
		...preferences,
		localModel: localModel?.id ?? '',
		resultLifetime: 'forever',
		termButton: true,
		downloadButton: true
	});

	const shortcuts = COMMAND_SHORTCUTS.map(({ description, key }) => ({
		description,
		keys: key && shortcutKeys(key)
	}));

	onMount(() => {
		const updateReader = () => {
			extensionActive = document.documentElement.querySelector(':scope > yomi-reader') !== null;
			if (extensionActive) {
				session?.stop();
				session = undefined;
			} else if (!session) {
				void detectExecutionProvider().then((provider) => (webGpu = provider === 'webgpu'));
				session = startInPageReader(
					untrack(() => settings),
					onShowSettings,
					chooseTranslator
				);
			}
		};
		const observer = new MutationObserver(updateReader);
		observer.observe(document.documentElement, { childList: true });
		updateReader();
		const stopWatching = watchPreferences((next) => (preferences = next));
		return () => {
			stopWatching();
			observer.disconnect();
			session?.stop();
		};
	});

	$effect(() => {
		const next = settings;
		const reader = session?.reader;
		untrack(() => reader?.updateSettings(next));
	});

	function updatePreferences(patch: Partial<Preferences>): void {
		preferences = { ...preferences, ...patch };
		savePreferences(patch);
	}

	function setTarget(value: string): void {
		if (isTargetLanguage(value)) updatePreferences({ targetLanguage: value });
	}

	function setTranslator(value: string): void {
		const kind = PLAYGROUND_TRANSLATORS.find((candidate) => candidate === value);
		if (kind) updatePreferences({ translator: kind });
	}

	function chooseTranslator(kind: TranslatorKind): void {
		setTranslator(kind);
		onShowSettings();
	}
</script>

{#if extensionActive}
	<Alert.Root>
		<TriangleAlertIcon />
		<Alert.Title>The Yomi extension runs on this page</Alert.Title>
		<Alert.Description>
			Use its Translate button on each page, and its popup's Select area for the canvas and the
			background image. To try the Playground's reader, turn off Yomi from its toolbar popup.
		</Alert.Description>
	</Alert.Root>
{:else}
	<Field.Group>
		<div class="grid grid-steps items-start gap-6">
			<Field.Field>
				<Field.Label for="in-page-language">Translate into</Field.Label>
				<Select.Root
					disabled={languagePackDownloading}
					type="single"
					bind:value={() => preferences.targetLanguage, setTarget}
				>
					<Select.Trigger id="in-page-language" class="w-full">
						{LANGUAGE_NAMES[preferences.targetLanguage]}
					</Select.Trigger>
					<Select.Content>
						<Select.Group>
							{#each TARGET_LANGUAGES as language (language)}
								<Select.Item value={language} label={LANGUAGE_NAMES[language]} />
							{/each}
						</Select.Group>
					</Select.Content>
				</Select.Root>
			</Field.Field>

			<Field.Field>
				<Field.Label for="in-page-translator">Translator</Field.Label>
				<Select.Root type="single" bind:value={() => preferences.translator, setTranslator}>
					<Select.Trigger id="in-page-translator" class="w-full">
						{TRANSLATOR_NAMES[preferences.translator]}
					</Select.Trigger>
					<Select.Content>
						<Select.Group>
							{#each PLAYGROUND_TRANSLATORS as kind (kind)}
								<Select.Item
									value={kind}
									label={TRANSLATOR_NAMES[kind]}
									disabled={kind === 'local' && webGpu === false}
								/>
							{/each}
						</Select.Group>
					</Select.Content>
				</Select.Root>
				<Field.Description>
					{#if webGpu === false}
						This device has no WebGPU, so only Chrome's translator is available.
					{:else if preferences.translator === 'chrome'}
						Built into Chrome. Translates each bubble on its own.
					{:else}
						Runs on your GPU and reads the whole page, so names and tone stay consistent.
					{/if}
				</Field.Description>
			</Field.Field>
		</div>

		{#if preferences.translator === 'chrome'}
			<ChromeLanguagePack
				target={preferences.targetLanguage}
				bind:downloading={languagePackDownloading}
			/>
		{:else if localModel}
			<ModelRow model={localModel} downloads={inPageDownloads} />
		{/if}

		<Field.Separator />

		<Field.Field orientation="horizontal">
			<Field.Content>
				<Field.Label for="in-page-auto">Translate as I scroll</Field.Label>
				<Field.Description>
					Each page translates when it enters the viewport, every time you open the playground.
				</Field.Description>
			</Field.Content>
			<Switch
				id="in-page-auto"
				bind:checked={
					() => preferences.autoTranslate, (value) => updatePreferences({ autoTranslate: value })
				}
			/>
		</Field.Field>

		<Field.Field orientation="horizontal">
			<Field.Content>
				<Field.Title>Only this visit</Field.Title>
				<Field.Description>
					Like the switch, but forgotten when you leave or reload the playground.
				</Field.Description>
			</Field.Content>
			<Button
				disabled={!session || preferences.autoTranslate || session.reader.translatingPage}
				onclick={() => session?.reader.translatePage()}
			>
				<LanguagesIcon />
				Translate this page
			</Button>
		</Field.Field>

		<Field.Field orientation="horizontal">
			<Field.Content>
				<Field.Label for="in-page-hover">Show buttons on hover</Field.Label>
				<Field.Description
					>Translate and Original over the page under the pointer. Without them, use the shortcuts,
					select an area or translate as you scroll.</Field.Description
				>
			</Field.Content>
			<Switch
				id="in-page-hover"
				bind:checked={
					() => preferences.hoverButtons, (value) => updatePreferences({ hoverButtons: value })
				}
			/>
		</Field.Field>

		<Field.Field orientation="horizontal">
			<Field.Content>
				<Field.Label for="in-page-bubbles-only">Translate bubbles only</Field.Label>
				<Field.Description
					>Sound effects, signs and other text outside speech bubbles stay as drawn.</Field.Description
				>
			</Field.Content>
			<Switch
				id="in-page-bubbles-only"
				bind:checked={
					() => preferences.bubblesOnly, (value) => updatePreferences({ bubblesOnly: value })
				}
			/>
		</Field.Field>

		<Field.Separator />

		<Field.Field orientation="horizontal">
			<Field.Content>
				<Field.Title>Translate an area</Field.Title>
				<Field.Description>
					For a page drawn on a canvas or an image Yomi cannot read. Chrome asks to share this tab,
					and the capture stays on your device.
				</Field.Description>
			</Field.Content>
			<Button
				size="sm"
				variant="secondary"
				disabled={!session}
				onclick={() => void session?.reader.selectArea()}
			>
				<CropIcon />
				Select area
			</Button>
		</Field.Field>

		<Field.Separator />

		<Field.Set>
			<Field.Legend variant="label">Shortcuts</Field.Legend>
			<ShortcutList {shortcuts} />
		</Field.Set>

		<Field.Separator />

		<Accordion.Root type="multiple">
			<Accordion.Item value="lettering">
				<Accordion.Trigger>Lettering</Accordion.Trigger>
				<Accordion.Content>
					<LetteringFields
						lettering={preferences.lettering}
						language={preferences.targetLanguage}
						fontUrl={letteringFontUrl}
						onchange={(lettering) => updatePreferences({ lettering })}
					/>
				</Accordion.Content>
			</Accordion.Item>
			<Accordion.Item value="glossary">
				<Accordion.Trigger>Glossary</Accordion.Trigger>
				<Accordion.Content>
					<GlossaryEditor />
				</Accordion.Content>
			</Accordion.Item>
			<Accordion.Item value="notes">
				<Accordion.Trigger>Translation notes</Accordion.Trigger>
				<Accordion.Content>
					<Field.Group>
						<TranslationNotesFields
							notes={preferences.notes}
							onChange={(notes) => updatePreferences({ notes })}
						/>
					</Field.Group>
				</Accordion.Content>
			</Accordion.Item>
		</Accordion.Root>
	</Field.Group>
{/if}
