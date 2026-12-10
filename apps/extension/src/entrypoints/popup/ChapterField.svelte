<script lang="ts">
	import { getChapterContext, locateSeries, type ChapterContext } from '@yomi/engine';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Field from '@yomi/svelte-ui/components/field';
	import type { PrepareChapter } from '@/lib/messages';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let { settings, tab }: { settings: SettingsState; tab: { id: number; url: string } } = $props();

	const chapter = $derived(locateSeries(tab.url).chapter);
	const target = $derived(settings.current.targetLanguage);
	let prepared = $state<ChapterContext | undefined>();
	let sendError = $state(false);

	$effect(() => {
		const [key, language] = [chapter, target];
		prepared = undefined;
		void getChapterContext(key, language).then((context) => {
			if (key === chapter && language === target) prepared = context;
		});
	});

	async function prepare(): Promise<void> {
		sendError = false;
		try {
			await browser.tabs.sendMessage(tab.id, { type: 'prepare-chapter' } satisfies PrepareChapter, {
				frameId: 0
			});
			window.close();
		} catch {
			sendError = true;
		}
	}
</script>

<Field.Field orientation="horizontal">
	<Field.Content>
		<Field.Label for="yomi-prepare-chapter">Prepare this chapter</Field.Label>
		<Field.Description>
			{#if prepared}
				<span class="tabular-nums"
					>Prepared from {prepared.pagesRead} of {prepared.pageCount} pages.</span
				>
			{:else}
				Reads its loaded pages first, so names and terms stay the same.
			{/if}
		</Field.Description>
		{#if sendError}
			<Field.Error>Reload the page, then try again.</Field.Error>
		{/if}
	</Field.Content>
	<Button id="yomi-prepare-chapter" size="sm" variant="secondary" onclick={prepare}>
		{prepared ? 'Prepare again' : 'Prepare'}
	</Button>
</Field.Field>
