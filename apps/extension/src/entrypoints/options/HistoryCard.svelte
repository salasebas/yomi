<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { RESULT_LIFETIMES, type HistoryEntry, type ResultLifetime } from '@yomi/engine';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Field from '@yomi/svelte-ui/components/field';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { toastTimer } from '@yomi/svelte-ui/toast-timer';
	import { toast } from 'svelte-sonner';
	import PlatformSelect from '@/lib/components/PlatformSelect.svelte';
	import type { SettingsState } from '@/lib/settings-state.svelte';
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

	$effect(() => {
		void saved.forgetExpired(lifetime);
	});

	function setLifetime(value: string): void {
		const chosen = RESULT_LIFETIMES.find((candidate) => candidate === value);
		if (chosen) void settings.update({ resultLifetime: chosen });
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
		return `${new URL(entry.pageUrl).host} · ${dates.format(entry.savedAt)} · ${images}`;
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>History</Card.Title>
		<Card.Description>Pages you translated, except in incognito windows.</Card.Description>
	</Card.Header>
	<Card.Content>
		<div class="flex flex-col gap-6">
			<Field.Field>
				<Field.Label for="yomi-result-lifetime">Auto-delete translations</Field.Label>
				<PlatformSelect
					id="yomi-result-lifetime"
					options={lifetimeOptions}
					bind:value={() => lifetime, setLifetime}
				/>
				<Field.Description>Includes the story so far of each series.</Field.Description>
			</Field.Field>

			{#if saved.pages === 0}
				<p class="text-sm text-muted-foreground">No translations yet.</p>
			{:else}
				<Item.Group>
					{#each saved.history as entry (`${entry.savedAt} ${entry.pageUrl}`)}
						<Item.Root variant="outline" size="xs">
							<a
								href={entry.pageUrl}
								target="_blank"
								rel="noreferrer"
								class="flex min-w-0 flex-1 rounded-md outline-offset-4 focus-visible:outline-3 [&:hover_[data-slot=item-title]]:underline"
							>
								<Item.Content class="min-w-0">
									<Item.Title class="max-w-full">
										<span class="truncate">{title(entry)}</span>
									</Item.Title>
									<Item.Description>{details(entry)}</Item.Description>
								</Item.Content>
							</a>
							<Item.Actions>
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label="Delete {title(entry)} from history"
									onclick={() => forget(entry)}
								>
									<XIcon />
								</Button>
							</Item.Actions>
						</Item.Root>
					{/each}
				</Item.Group>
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
		</div>
	</Card.Content>
</Card.Root>
