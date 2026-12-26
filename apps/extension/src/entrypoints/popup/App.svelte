<script lang="ts">
	import CropIcon from '@lucide/svelte/icons/crop';
	import FolderOpenIcon from '@lucide/svelte/icons/folder-open';
	import KeyboardIcon from '@lucide/svelte/icons/keyboard';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import { isTargetLanguage, LANGUAGE_NAMES, TARGET_LANGUAGES } from '@yomi/engine';
	import {
		isTranslatorKind,
		TRANSLATOR_NAMES,
		TRANSLATORS,
		type TranslatorKind
	} from '@yomi/reader/job';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Field from '@yomi/svelte-ui/components/field';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import * as ToggleGroup from '@yomi/svelte-ui/components/toggle-group';
	import { ModeToggle } from '@yomi/svelte-ui/mode-toggle';
	import { ModeWatcher } from 'mode-watcher';
	import Shortcuts from '@/lib/components/Shortcuts.svelte';
	import { sendCommand } from '@/lib/messages';
	import { TRANSLATOR_DESCRIPTIONS, TranslatorSetups } from '@/lib/translator-setups.svelte';
	import type { ModelDownloads } from '@yomi/reader';
	import type { ReaderCommand } from '@yomi/reader/commands';
	import type { SettingsState } from '@/lib/settings-state.svelte';
	import SettingWord from './SettingWord.svelte';
	import SetupStep from './SetupStep.svelte';

	let {
		settings,
		downloads,
		tab
	}: {
		settings: SettingsState;
		downloads: ModelDownloads;
		/** The active tab, when it shows a web page. */
		tab: { readonly id: number; readonly site: string } | undefined;
	} = $props();

	type Setting = 'language' | 'translator';

	interface Choices {
		readonly label: string;
		readonly value: string;
		readonly options: readonly {
			readonly value: string;
			readonly label: string;
			readonly disabled?: boolean;
		}[];
		readonly note?: string;
		readonly choose: (value: string) => void;
	}

	const TRANSLATOR_WORDS: Record<TranslatorKind, string> = {
		chrome: 'Chrome',
		nano: 'Gemini Nano',
		local: 'a local model',
		api: 'your API key'
	};

	const current = $derived(settings.current);
	const setups = new TranslatorSetups(
		() => settings.current,
		() => downloads
	);
	const autoTranslate = $derived(
		tab !== undefined && current.autoTranslateSites.includes(tab.site)
	);

	let open = $state<Setting>();
	let showShortcuts = $state(false);
	let failedCommand = $state<ReaderCommand>();
	let savingEnabled = $state(false);
	let enableError = $state(false);

	const choices = $derived.by((): Choices | undefined => {
		switch (open) {
			case undefined:
				return undefined;
			case 'language':
				return {
					label: 'Translate into',
					value: current.targetLanguage,
					options: TARGET_LANGUAGES.map((value) => ({ value, label: LANGUAGE_NAMES[value] })),
					choose: (value) => {
						if (isTargetLanguage(value)) void settings.update({ targetLanguage: value });
					}
				};
			case 'translator':
				return {
					label: 'Translator',
					value: current.translator,
					options: TRANSLATORS.map((value) => ({
						value,
						label: TRANSLATOR_NAMES[value],
						disabled: setups.of(value).kind === 'unavailable' && value !== current.translator
					})),
					note: TRANSLATOR_DESCRIPTIONS[current.translator],
					choose: (value) => {
						if (isTranslatorKind(value)) void settings.update({ translator: value });
					}
				};
		}
	});

	async function setEnabled(enabled: boolean): Promise<void> {
		savingEnabled = true;
		enableError = false;
		try {
			await settings.update({ enabled });
		} catch {
			enableError = true;
		} finally {
			savingEnabled = false;
		}
	}

	function setAutoTranslate(enabled: boolean): void {
		if (!tab) return;
		const { site } = tab;
		const others = current.autoTranslateSites.filter((other) => other !== site);
		void settings.update({ autoTranslateSites: enabled ? [...others, site] : others });
	}

	async function runOnPage(command: ReaderCommand): Promise<void> {
		if (!tab) return;
		failedCommand = undefined;
		try {
			await sendCommand(tab.id, command);
			window.close();
		} catch {
			failedCommand = command;
		}
	}

	function openSettings(): void {
		void browser.runtime.openOptionsPage();
	}

	function toggle(setting: Setting): void {
		open = open === setting ? undefined : setting;
	}
</script>

{#snippet pageActions(checking: boolean)}
	{#if autoTranslate}
		<Button
			variant="secondary"
			size="lg"
			class="w-full"
			disabled={checking}
			onclick={() => runOnPage('select-area')}
		>
			<CropIcon />
			Select area
		</Button>
	{:else}
		<div class="flex gap-2">
			<Button
				size="lg"
				class="flex-1"
				disabled={!tab || checking}
				onclick={() => runOnPage('translate-page')}
			>
				<LanguagesIcon />
				Translate this page
			</Button>
			<Button
				variant="secondary"
				size="icon-lg"
				aria-label="Select area"
				title="Select area"
				disabled={!tab || checking}
				onclick={() => runOnPage('select-area')}
			>
				<CropIcon />
			</Button>
		</div>
	{/if}
	{#if !tab}
		<Field.Description>Yomi can’t run on this page.</Field.Description>
	{:else if failedCommand}
		<Field.Error>Reload the page to use Yomi on it.</Field.Error>
	{/if}
{/snippet}

<ModeWatcher synchronousModeChanges />

<main class="flex w-80 flex-col gap-4 p-4">
	<header class="flex items-center justify-between">
		<div class="flex items-center gap-2.5">
			<h1 class="text-base font-semibold tracking-tight">Yomi</h1>
			<Switch
				size="sm"
				aria-label="Enable Yomi"
				disabled={savingEnabled}
				bind:checked={() => current.enabled, setEnabled}
			/>
		</div>
		<div class="-me-1.5 flex items-center">
			<Button
				variant={showShortcuts ? 'secondary' : 'ghost'}
				size="icon-sm"
				aria-label="Shortcuts"
				aria-expanded={showShortcuts}
				onclick={() => (showShortcuts = !showShortcuts)}
			>
				<KeyboardIcon />
			</Button>
			<ModeToggle size="icon-sm" animateExternalChanges />
			<Button variant="ghost" size="icon-sm" aria-label="Settings" onclick={openSettings}>
				<SettingsIcon />
			</Button>
		</div>
	</header>

	{#if enableError}
		<Field.Error>Could not save. Try again.</Field.Error>
	{/if}

	{#if showShortcuts}
		<Shortcuts />
	{:else if !current.enabled}
		<p class="text-xl font-medium tracking-tight text-muted-foreground">Paused on every site.</p>
	{:else}
		<p class="text-xl font-medium tracking-tight text-balance text-muted-foreground">
			Japanese into <SettingWord
				label="Translate into"
				value={LANGUAGE_NAMES[current.targetLanguage]}
				open={open === 'language'}
				disabled={setups.languageLocked}
				onToggle={() => toggle('language')}
			/> with <SettingWord
				label="Translator"
				value={TRANSLATOR_WORDS[current.translator]}
				open={open === 'translator'}
				onToggle={() => toggle('translator')}
			/>
		</p>

		{#if choices}
			{#key open}
				<div
					class="flex flex-col gap-3 duration-200 ease-out-strong motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1"
				>
					<ToggleGroup.Root
						type="single"
						variant="outline"
						size="sm"
						spacing={1.5}
						class="flex-wrap"
						aria-label={choices.label}
						bind:value={() => choices.value, (value) => value && choices.choose(value)}
					>
						{#each choices.options as option (option.value)}
							<ToggleGroup.Item
								value={option.value}
								disabled={option.disabled || (open === 'language' && setups.languageLocked)}
								>{option.label}</ToggleGroup.Item
							>
						{/each}
					</ToggleGroup.Root>
					{#if choices.note}
						<Field.Description>{choices.note}</Field.Description>
					{/if}
				</div>
			{/key}
		{/if}

		<div class="flex flex-col gap-2">
			<SetupStep
				setup={setups.of(current.translator)}
				error={setups.error(current.translator)}
				{openSettings}
				children={pageActions}
			/>
		</div>

		{#if tab}
			<Field.Field orientation="horizontal">
				<Field.Content>
					<Field.Label for="yomi-auto-translate">Translate as you scroll</Field.Label>
					<Field.Description>Only on {tab.site}</Field.Description>
				</Field.Content>
				<Switch id="yomi-auto-translate" bind:checked={() => autoTranslate, setAutoTranslate} />
			</Field.Field>
		{/if}
	{/if}

	{#if !showShortcuts}
		<Button
			variant="ghost"
			class="w-full"
			onclick={() => browser.tabs.create({ url: browser.runtime.getURL('/files.html') })}
		>
			<FolderOpenIcon />
			Read a file
		</Button>
	{/if}
</main>
