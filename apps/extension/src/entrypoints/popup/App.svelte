<script lang="ts">
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Field from '@yomi/svelte-ui/components/field';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import { ModeToggle } from '@yomi/svelte-ui/mode-toggle';
	import { ModeWatcher } from 'mode-watcher';
	import { isSourceLanguage, LANGUAGE_NAMES, SOURCE_LANGUAGES } from '@yomi/engine';
	import PlatformSelect from '@/lib/components/PlatformSelect.svelte';
	import TranslatorFields from '@/lib/components/TranslatorFields.svelte';
	import type { ModelDownloads } from '@yomi/reader';
	import { siteLanguage, withSiteLanguage } from '@/lib/settings';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let {
		settings,
		downloads,
		site
	}: { settings: SettingsState; downloads: ModelDownloads; site: string | undefined } = $props();

	const autoTranslate = $derived(
		site !== undefined && settings.current.autoTranslateSites.includes(site)
	);
	const source = $derived(siteLanguage(settings.current, site ?? ''));
	const sourceOptions = SOURCE_LANGUAGES.map((language) => ({
		value: language,
		label: LANGUAGE_NAMES[language],
		disabled: false
	}));

	function setSource(value: string): void {
		if (!site || !isSourceLanguage(value)) return;
		void settings.update({ siteLanguages: withSiteLanguage(settings.current, site, value) });
	}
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
		<Field.Field>
			<Field.Label for="yomi-site-language">Language on this site</Field.Label>
			{#if site}
				<PlatformSelect
					id="yomi-site-language"
					options={sourceOptions}
					bind:value={() => source, setSource}
				/>
			{:else}
				<Field.Description>Not available on this page.</Field.Description>
			{/if}
		</Field.Field>

		<TranslatorFields {settings} {downloads} sources={[source]} />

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
	</Field.Group>
</main>
