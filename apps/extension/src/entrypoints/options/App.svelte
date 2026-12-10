<script lang="ts">
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Field from '@yomi/svelte-ui/components/field';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import { ModeToggle } from '@yomi/svelte-ui/mode-toggle';
	import { ModeWatcher } from 'mode-watcher';
	import TranslatorFields from '@/lib/components/TranslatorFields.svelte';
	import { LetteringFields, type ModelDownloads } from '@yomi/reader';
	import { letteringFontUrl } from '@/lib/lettering-fonts';
	import type { SettingsState } from '@/lib/settings-state.svelte';
	import SitesCard from './SitesCard.svelte';
	import StorageCard from './StorageCard.svelte';
	import Welcome from './Welcome.svelte';

	let { settings, downloads }: { settings: SettingsState; downloads: ModelDownloads } = $props();
</script>

<ModeWatcher synchronousModeChanges />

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
						<Field.Description>
							Translate and Original over the image under the pointer. Right-clicking an image
							offers the same actions.
						</Field.Description>
					</Field.Content>
					<Switch
						id="yomi-hover-buttons"
						bind:checked={
							() => settings.current.hoverButtons,
							(hoverButtons) => void settings.update({ hoverButtons })
						}
					/>
				</Field.Field>
			</Field.Group>
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title>Lettering</Card.Title>
			<Card.Description>How translations are written over the page.</Card.Description>
		</Card.Header>
		<Card.Content>
			<LetteringFields
				lettering={settings.current.lettering}
				language={settings.current.targetLanguage}
				fontUrl={letteringFontUrl}
				onchange={(lettering) => void settings.update({ lettering })}
			/>
		</Card.Content>
	</Card.Root>

	<SitesCard {settings} />
	<StorageCard {downloads} />
</main>
