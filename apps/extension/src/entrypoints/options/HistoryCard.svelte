<script lang="ts">
	import { RESULT_LIFETIMES, type HistoryEntry, type ResultLifetime } from '@yomi/engine';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Field from '@yomi/svelte-ui/components/field';
	import * as Item from '@yomi/svelte-ui/components/item';
	import PlatformSelect from '@/lib/components/PlatformSelect.svelte';
	import type { SettingsState } from '@/lib/settings-state.svelte';
	import type { SavedTranslations } from './saved-translations.svelte';

	let { settings, saved }: { settings: SettingsState; saved: SavedTranslations } = $props();

	const LIFETIME_NAMES: Record<ResultLifetime, string> = {
		day: 'One day',
		week: 'One week',
		month: 'One month',
		forever: 'Until you clear them'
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

	function details(entry: HistoryEntry): string {
		const images = `${entry.images} ${entry.images === 1 ? 'image' : 'images'}`;
		return `${new URL(entry.pageUrl).host} · ${dates.format(entry.savedAt)} · ${images}`;
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>History</Card.Title>
		<Card.Description>
			The pages you translated, newest first. They stay in this browser, and pages in incognito
			windows are not saved.
		</Card.Description>
	</Card.Header>
	<Card.Content>
		<div class="flex flex-col gap-6">
			<Field.Field>
				<Field.Label for="yomi-result-lifetime">Keep translations for</Field.Label>
				<PlatformSelect
					id="yomi-result-lifetime"
					options={lifetimeOptions}
					bind:value={() => lifetime, setLifetime}
				/>
				<Field.Description>
					Older translations are deleted when you pick a shorter time, and again each time Yomi
					translates an image or you open this page.
				</Field.Description>
			</Field.Field>

			{#if saved.pages === 0}
				<p class="text-sm text-muted-foreground">No translations yet.</p>
			{:else}
				<Item.Group>
					{#each saved.history as entry (`${entry.savedAt} ${entry.pageUrl}`)}
						<Item.Root variant="outline" size="xs">
							{#snippet child({ props })}
								<a href={entry.pageUrl} target="_blank" rel="noreferrer" {...props}>
									<Item.Content class="min-w-0">
										<Item.Title class="max-w-full">
											<span class="truncate">{entry.pageTitle || entry.pageUrl}</span>
										</Item.Title>
										<Item.Description>{details(entry)}</Item.Description>
									</Item.Content>
								</a>
							{/snippet}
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
