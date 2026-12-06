<script lang="ts">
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
	import type { TabRequest } from '@/lib/messages';
	import type { ModelDownloads } from '@yomi/reader';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let {
		settings,
		downloads,
		site,
		tabId
	}: {
		settings: SettingsState;
		downloads: ModelDownloads;
		site: string | undefined;
		tabId: number | undefined;
	} = $props();

	const autoTranslate = $derived(
		site !== undefined && settings.current.autoTranslateSites.includes(site)
	);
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

	let pageError = $state(false);

	async function translatePage(): Promise<void> {
		if (tabId === undefined) return;
		pageError = false;
		try {
			await browser.tabs.sendMessage(tabId, {
				type: 'command',
				command: 'translate-page'
			} satisfies TabRequest);
			window.close();
		} catch {
			pageError = true;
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
					disabled={!site || tabId === undefined || !settings.current.enabled || autoTranslate}
					onclick={translatePage}
				>
					<LanguagesIcon />
					Translate this page
				</Button>
				{#if pageError}
					<Field.Error>Reload the page, then try again.</Field.Error>
				{/if}
			</Field.Content>
			<Switch
				id="yomi-auto-translate"
				disabled={!site || !settings.current.enabled}
				bind:checked={() => autoTranslate, setAutoTranslate}
			/>
		</Field.Field>
	</Field.Group>
</main>
