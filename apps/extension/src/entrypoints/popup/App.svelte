<script lang="ts">
	import CropIcon from '@lucide/svelte/icons/crop';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Field from '@yomi/svelte-ui/components/field';
	import { Kbd } from '@yomi/svelte-ui/components/kbd';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import { ModeToggle } from '@yomi/svelte-ui/mode-toggle';
	import { ModeWatcher } from 'mode-watcher';
	import TranslatorFields from '@/lib/components/TranslatorFields.svelte';
	import type { ModelDownloads } from '@yomi/reader';
	import { sendAreaRequest } from '@/lib/messages';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let {
		settings,
		downloads,
		tab,
		shortcut
	}: {
		settings: SettingsState;
		downloads: ModelDownloads;
		/** The active tab, when it shows a web page. */
		tab: { readonly id: number; readonly site: string } | undefined;
		shortcut: string | undefined;
	} = $props();

	const site = $derived(tab?.site);
	const autoTranslate = $derived(
		site !== undefined && settings.current.autoTranslateSites.includes(site)
	);
	let areaError = $state(false);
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

	async function selectArea(): Promise<void> {
		if (!tab) return;
		areaError = false;
		try {
			await sendAreaRequest(tab.id, { type: 'area', command: 'select-area' });
			window.close();
		} catch {
			areaError = true;
		}
	}

	function setAutoTranslate(enabled: boolean): void {
		if (!site) return;
		const others = settings.current.autoTranslateSites.filter((other) => other !== site);
		void settings.update({ autoTranslateSites: enabled ? [...others, site] : others });
	}
</script>

<ModeWatcher synchronousModeChanges />

<main class="flex w-80 flex-col gap-4 p-4">
	<header class="flex items-center justify-between gap-2">
		<h1 class="text-base font-semibold tracking-tight">Yomi</h1>
		<div class="flex items-center gap-1">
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
					{#if shortcut}
						Shortcut <Kbd>{shortcut}</Kbd>
					{/if}
				</Field.Description>
				{#if areaError}
					<Field.Error>Reload the page to use Yomi on it.</Field.Error>
				{/if}
			</Field.Content>
			<Button
				size="sm"
				variant="secondary"
				disabled={!tab || !settings.current.enabled}
				onclick={selectArea}
			>
				<CropIcon />
				Select area
			</Button>
		</Field.Field>
	</Field.Group>
</main>
