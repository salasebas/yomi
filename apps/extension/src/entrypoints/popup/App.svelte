<script lang="ts">
	import CropIcon from '@lucide/svelte/icons/crop';
	import KeyboardIcon from '@lucide/svelte/icons/keyboard';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Field from '@yomi/svelte-ui/components/field';
	import * as Popover from '@yomi/svelte-ui/components/popover';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import { ModeToggle } from '@yomi/svelte-ui/mode-toggle';
	import { ModeWatcher } from 'mode-watcher';
	import Shortcuts from '@/lib/components/Shortcuts.svelte';
	import TranslatorFields from '@/lib/components/TranslatorFields.svelte';
	import type { ModelDownloads } from '@yomi/reader';
	import type { ReaderCommand } from '@yomi/reader/commands';
	import { sendCommand } from '@/lib/messages';
	import type { SettingsState } from '@/lib/settings-state.svelte';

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

	const site = $derived(tab?.site);
	const autoTranslate = $derived(
		site !== undefined && settings.current.autoTranslateSites.includes(site)
	);
	let failedCommand = $state<ReaderCommand>();
	let savingEnabled = $state(false);
	let enableError = $state(false);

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

	function setAutoTranslate(enabled: boolean): void {
		if (!site) return;
		const others = settings.current.autoTranslateSites.filter((other) => other !== site);
		void settings.update({ autoTranslateSites: enabled ? [...others, site] : others });
	}
</script>

<ModeWatcher synchronousModeChanges />

<main class="flex w-96 flex-col gap-4 p-4">
	<header class="flex items-center justify-between gap-2">
		<h1 class="text-base font-semibold tracking-tight">Yomi</h1>
		<div class="flex items-center gap-1">
			<Popover.Root>
				<Popover.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="icon-sm" aria-label="Shortcuts">
							<KeyboardIcon />
						</Button>
					{/snippet}
				</Popover.Trigger>
				<Popover.Content align="end">
					<Popover.Header>
						<Popover.Title>Shortcuts</Popover.Title>
					</Popover.Header>
					<Shortcuts />
				</Popover.Content>
			</Popover.Root>
			<ModeToggle size="icon-sm" animateExternalChanges />
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label="Settings"
				onclick={() => browser.runtime.openOptionsPage()}
			>
				<SettingsIcon />
			</Button>
		</div>
	</header>

	<Field.Group>
		<Field.Field orientation="horizontal">
			<Field.Content>
				<Field.Label for="yomi-enabled">Enable Yomi</Field.Label>
				<Field.Description>Allow translation on all sites.</Field.Description>
				{#if enableError}
					<Field.Error>Could not save. Try again.</Field.Error>
				{/if}
			</Field.Content>
			<Switch
				id="yomi-enabled"
				disabled={savingEnabled}
				bind:checked={() => settings.current.enabled, setEnabled}
			/>
		</Field.Field>
	</Field.Group>

	<Field.Group>
		<TranslatorFields {settings} {downloads} />

		<Field.Separator />

		<Field.Field orientation="horizontal">
			<Field.Content>
				<Field.Label for="yomi-auto-translate">Translate this site as I scroll</Field.Label>
				<Field.Description>{site ?? 'Not available on this page.'}</Field.Description>
				<Button
					class="mbs-2 self-start"
					size="sm"
					disabled={!tab || !settings.current.enabled || autoTranslate}
					onclick={() => runOnPage('translate-page')}
				>
					<LanguagesIcon />
					Translate this page
				</Button>
				{#if failedCommand === 'translate-page'}
					<Field.Error>Reload the page to use Yomi on it.</Field.Error>
				{/if}
			</Field.Content>
			<Switch
				id="yomi-auto-translate"
				disabled={!site || !settings.current.enabled}
				bind:checked={() => autoTranslate, setAutoTranslate}
			/>
		</Field.Field>

		<Field.Separator />

		<Field.Field orientation="horizontal">
			<Field.Content>
				<Field.Title>Translate an area</Field.Title>
				<Field.Description>
					For pages drawn on a canvas and images Yomi cannot read.
				</Field.Description>
				{#if failedCommand === 'select-area'}
					<Field.Error>Reload the page to use Yomi on it.</Field.Error>
				{/if}
			</Field.Content>
			<Button
				size="sm"
				variant="secondary"
				disabled={!tab || !settings.current.enabled}
				onclick={() => runOnPage('select-area')}
			>
				<CropIcon />
				Select area
			</Button>
		</Field.Field>
	</Field.Group>
</main>
