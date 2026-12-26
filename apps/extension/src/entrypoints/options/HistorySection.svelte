<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { RESULT_LIFETIMES, type HistoryEntry, type ResultLifetime } from '@yomi/engine';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { toastTimer } from '@yomi/svelte-ui/toast-timer';
	import { toast } from 'svelte-sonner';
	import type { SettingsState } from '@/lib/settings-state.svelte';
	import { isVolumeUrl } from '@/lib/volume/volume';
	import PlatformSelect from './PlatformSelect.svelte';
	import SettingRow from './SettingRow.svelte';
	import SettingRows from './SettingRows.svelte';
	import type { SavedTranslations } from './saved-translations.svelte';

	let { settings, saved }: { settings: SettingsState; saved: SavedTranslations } = $props();

	const LIFETIME_NAMES: Record<ResultLifetime, string> = {
		day: 'After one day',
		week: 'After one week',
		month: 'After one month',
		forever: 'Never'
	};

	const lifetimeOptions = RESULT_LIFETIMES.map((lifetime) => ({
		value: lifetime,
		label: LIFETIME_NAMES[lifetime],
		disabled: false
	}));

	const lifetime = $derived(settings.current.resultLifetime);

	function setLifetime(value: string): void {
		const chosen = RESULT_LIFETIMES.find((candidate) => candidate === value);
		if (chosen)
			void settings
				.update({ resultLifetime: chosen })
				.catch(() => toast.error('Could not save the auto-delete setting. Try again.'));
	}

	const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

	function title(entry: HistoryEntry): string {
		return entry.pageTitle || entry.pageUrl;
	}

	async function forget(entry: HistoryEntry): Promise<void> {
		const forgotten = await saved.forget(entry);
		toast('Deleted from history', {
			...toastTimer(4000),
			description: title(entry),
			action: { label: 'Undo', onClick: () => void saved.restore(forgotten) }
		});
	}

	function details(entry: HistoryEntry): string {
		const images = `${entry.images} ${entry.images === 1 ? 'image' : 'images'}`;
		const place = isVolumeUrl(entry.pageUrl) ? 'File on this device' : new URL(entry.pageUrl).host;
		return `${place} · ${dates.format(entry.savedAt)} · ${images}`;
	}
</script>

<SettingRows>
	<SettingRow
		title="Auto-delete translations"
		description="Includes the story so far of each series."
		labelFor="yomi-result-lifetime"
	>
		<div class="w-40">
			<PlatformSelect
				id="yomi-result-lifetime"
				options={lifetimeOptions}
				bind:value={() => lifetime, setLifetime}
			/>
		</div>
	</SettingRow>
</SettingRows>

<section class="flex flex-col gap-3">
	<div class="flex flex-col gap-1 text-sm">
		<h2 class="font-medium">Pages you translated</h2>
		<p class="text-muted-foreground">
			{saved.pages === 0 ? 'None yet.' : 'Incognito windows are left out.'}
		</p>
	</div>
	{#if saved.history.length > 0}
		<SettingRows role="list">
			{#each saved.history as entry (`${entry.savedAt} ${entry.pageUrl}`)}
				<div role="listitem" class="flex items-center gap-3 text-sm">
					{#if isVolumeUrl(entry.pageUrl)}
						<div class="flex min-w-0 flex-1 flex-col gap-0.5">
							<span class="truncate font-medium">{title(entry)}</span>
							<span class="truncate text-muted-foreground tabular-nums">{details(entry)}</span>
						</div>
					{:else}
						<a
							href={entry.pageUrl}
							target="_blank"
							rel="noreferrer"
							class="group flex min-w-0 flex-1 flex-col gap-0.5 rounded-md outline-offset-4 focus-visible:outline-3"
						>
							<span class="truncate font-medium group-hover:underline">{title(entry)}</span>
							<span class="truncate text-muted-foreground tabular-nums">{details(entry)}</span>
						</a>
					{/if}
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Delete {title(entry)} from history"
						onclick={() => forget(entry)}
					>
						<XIcon />
					</Button>
				</div>
			{/each}
		</SettingRows>
		{#if saved.moreHistory}
			<Button
				variant="outline"
				size="sm"
				class="self-start"
				onclick={() => saved.showMoreHistory()}
			>
				Show more
			</Button>
		{/if}
	{/if}
</section>
