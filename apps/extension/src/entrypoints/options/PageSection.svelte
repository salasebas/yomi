<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import type { SettingsState } from '@/lib/settings-state.svelte';
	import SettingRow from './SettingRow.svelte';

	let { settings }: { settings: SettingsState } = $props();

	const sites = $derived(settings.current.autoTranslateSites);

	function remove(site: string): void {
		void settings.update({ autoTranslateSites: sites.filter((other) => other !== site) });
	}
</script>

<div class="divide-y rounded-2xl border bg-card">
	<SettingRow
		title="Show buttons on hover"
		description="You can also right-click an image or use a shortcut."
		labelFor="yomi-hover-buttons"
	>
		<Switch
			id="yomi-hover-buttons"
			bind:checked={
				() => settings.current.hoverButtons,
				(hoverButtons) => void settings.update({ hoverButtons })
			}
		/>
	</SettingRow>
	<SettingRow
		title="Add a term button"
		description="Saves a name to the glossary from a translated image."
		labelFor="yomi-term-button"
	>
		<Switch
			id="yomi-term-button"
			disabled={!settings.current.hoverButtons}
			bind:checked={
				() => settings.current.termButton, (termButton) => void settings.update({ termButton })
			}
		/>
	</SettingRow>
	<SettingRow
		title="Download button"
		description="You can also download a translated image from its right-click menu."
		labelFor="yomi-download-button"
	>
		<Switch
			id="yomi-download-button"
			disabled={!settings.current.hoverButtons}
			bind:checked={
				() => settings.current.downloadButton,
				(downloadButton) => void settings.update({ downloadButton })
			}
		/>
	</SettingRow>
	<SettingRow
		title="Translate bubbles only"
		description="Sound effects, signs and other text outside speech bubbles stay as drawn."
		labelFor="yomi-bubbles-only"
	>
		<Switch
			id="yomi-bubbles-only"
			bind:checked={
				() => settings.current.bubblesOnly, (bubblesOnly) => void settings.update({ bubblesOnly })
			}
		/>
	</SettingRow>
</div>

<section class="flex flex-col gap-3">
	<div class="flex flex-col gap-1 text-sm">
		<h2 class="font-medium">Sites translated as you scroll</h2>
		<p class="text-muted-foreground">Turn one on from Yomi’s toolbar button while you read it.</p>
	</div>
	{#if sites.length > 0}
		<div class="divide-y rounded-2xl border bg-card">
			{#each sites as site (site)}
				<SettingRow title={site}>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Remove {site}"
						onclick={() => remove(site)}
					>
						<XIcon />
					</Button>
				</SettingRow>
			{/each}
		</div>
	{/if}
</section>
