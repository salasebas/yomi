<script lang="ts">
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Field from '@yomi/svelte-ui/components/field';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import { Toaster } from '@yomi/svelte-ui/components/sonner';
	import { ModeToggle } from '@yomi/svelte-ui/mode-toggle';
	import { ModeWatcher } from 'mode-watcher';
	import Shortcuts from '@/lib/components/Shortcuts.svelte';
	import TranslatorFields from '@/lib/components/TranslatorFields.svelte';
	import type { ModelDownloads } from '@yomi/reader';
	import type { SettingsState } from '@/lib/settings-state.svelte';
	import HistoryCard from './HistoryCard.svelte';
	import { SavedTranslations } from './saved-translations.svelte';
	import SitesCard from './SitesCard.svelte';
	import StorageCard from './StorageCard.svelte';
	import Welcome from './Welcome.svelte';

	let { settings, downloads }: { settings: SettingsState; downloads: ModelDownloads } = $props();

	const saved = new SavedTranslations();
</script>

<ModeWatcher synchronousModeChanges />
<Toaster />

<main class="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10">
	<header class="flex items-start justify-between gap-4">
		<div class="flex flex-col gap-1">
			<h1 class="text-2xl font-semibold tracking-tight">Yomi</h1>
			<p class="text-muted-foreground">
				Translate Japanese manga in place. Images never leave your device.
			</p>
		</div>
		<ModeToggle animateExternalChanges />
	</header>

	{#if !settings.current.onboarded}
		<Welcome {settings} />
	{/if}

	<Card.Root>
		<Card.Header>
			<Card.Title>Translation</Card.Title>
		</Card.Header>
		<Card.Content>
			<Field.Group>
				<TranslatorFields {settings} {downloads} />

				<Field.Separator />

				<Field.Field orientation="horizontal">
					<Field.Content>
						<Field.Label for="yomi-hover-buttons">Show buttons on hover</Field.Label>
						<Field.Description
							>You can also right-click an image or use a shortcut.</Field.Description
						>
					</Field.Content>
					<Switch
						id="yomi-hover-buttons"
						bind:checked={
							() => settings.current.hoverButtons,
							(hoverButtons) => void settings.update({ hoverButtons })
						}
					/>
				</Field.Field>

				<Field.Field orientation="horizontal">
					<Field.Content>
						<Field.Label for="yomi-bubbles-only">Translate bubbles only</Field.Label>
						<Field.Description>
							Sound effects, signs and other text outside speech bubbles stay as drawn.
						</Field.Description>
					</Field.Content>
					<Switch
						id="yomi-bubbles-only"
						bind:checked={
							() => settings.current.bubblesOnly,
							(bubblesOnly) => void settings.update({ bubblesOnly })
						}
					/>
				</Field.Field>
			</Field.Group>
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title>Shortcuts</Card.Title>
			<Card.Description
				>Right-click an image to translate it or to show its original.</Card.Description
			>
		</Card.Header>
		<Card.Content>
			<Shortcuts />
		</Card.Content>
	</Card.Root>

	<SitesCard {settings} />
	<HistoryCard {settings} {saved} />
	<StorageCard {downloads} {saved} />
</main>
