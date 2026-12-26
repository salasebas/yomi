<script lang="ts">
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Sidebar from '@yomi/svelte-ui/components/sidebar';
	import { Toaster } from '@yomi/svelte-ui/components/sonner';
	import { ModeWatcher } from 'mode-watcher';
	import Shortcuts from '@/lib/components/Shortcuts.svelte';
	import { TranslatorSetups } from '@/lib/translator-setups.svelte';
	import { LetteringFields, type ModelDownloads } from '@yomi/reader';
	import { letteringFontUrl } from '@/lib/lettering-fonts';
	import type { SettingsState } from '@/lib/settings-state.svelte';
	import HistorySection from './HistorySection.svelte';
	import PageSection from './PageSection.svelte';
	import { SavedTranslations } from './saved-translations.svelte';
	import SettingsNav, { SECTIONS } from './SettingsNav.svelte';
	import StorageSection from './StorageSection.svelte';
	import TranslationSection from './TranslationSection.svelte';

	let { settings, downloads }: { settings: SettingsState; downloads: ModelDownloads } = $props();

	const saved = new SavedTranslations();
	const lifetime = $derived(settings.current.resultLifetime);
	$effect(() => {
		void saved.forgetExpired(lifetime);
	});

	const setups = new TranslatorSetups(
		() => settings.current,
		() => downloads
	);
	const setup = $derived(setups.of(settings.current.translator));

	let hash = $state(location.hash);
	const section = $derived(SECTIONS.find(({ id }) => `#${id}` === hash) ?? SECTIONS[0]);

	const counts = new Intl.NumberFormat();
	const details = $derived({
		translation: ['needed', 'incomplete', 'unavailable'].includes(setup.kind)
			? 'Set up'
			: undefined,
		history: saved.pages ? counts.format(saved.pages) : undefined
	});

	function showSection(): void {
		hash = location.hash;
		window.scrollTo({ top: 0, behavior: 'instant' });
	}
</script>

<svelte:window onhashchange={showSection} />
<ModeWatcher synchronousModeChanges />
<Toaster />

<Sidebar.Provider bind:open={() => true, () => {}}>
	<SettingsNav current={section.id} {details} />
	<Sidebar.Inset>
		<div class="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-10">
			<header class="flex items-center gap-2">
				<div class="md:hidden"><Sidebar.Trigger /></div>
				<h1 class="text-xl font-semibold tracking-tight">{section.name}</h1>
			</header>

			{#if section.id === 'translation'}
				<TranslationSection {settings} {setups} />
			{:else if section.id === 'page'}
				<PageSection {settings} />
			{:else if section.id === 'lettering'}
				<Card.Root size="sm">
					<Card.Content>
						<LetteringFields
							lettering={settings.current.lettering}
							language={settings.current.targetLanguage}
							fontUrl={letteringFontUrl}
							onchange={(lettering) => void settings.update({ lettering })}
						/>
					</Card.Content>
				</Card.Root>
			{:else if section.id === 'shortcuts'}
				<Card.Root size="sm">
					<Card.Content>
						<Shortcuts />
					</Card.Content>
				</Card.Root>
			{:else if section.id === 'history'}
				<HistorySection {settings} {saved} />
			{:else}
				<StorageSection {downloads} {saved} />
			{/if}
		</div>
	</Sidebar.Inset>
</Sidebar.Provider>
