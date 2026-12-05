<script lang="ts">
	import {
		chromeTranslatorAvailability,
		createChromeTranslator,
		LANGUAGE_NAMES,
		type ChromeTranslatorAvailability,
		type DownloadProgress,
		type TargetLanguage
	} from '@yomi/engine';
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { Progress } from '@yomi/svelte-ui/components/progress';

	let { target }: { target: TargetLanguage } = $props();

	let availability = $state<ChromeTranslatorAvailability | undefined>();
	let progress = $state<DownloadProgress | undefined>();
	let error = $state<string | undefined>();

	$effect(() => {
		const language = target;
		availability = undefined;
		void chromeTranslatorAvailability(language).then((value) => {
			if (language === target) availability = value;
		});
	});

	const description = $derived.by(() => {
		switch (availability) {
			case undefined:
				return 'Checking…';
			case 'available':
				return 'Installed. Chrome translates offline on this device.';
			case 'downloadable':
				return 'Chrome downloads this language pack once, then translates offline.';
			case 'downloading':
				return 'Chrome is downloading this language pack.';
			case 'unavailable':
				return `Chrome can't translate Japanese to ${LANGUAGE_NAMES[target]} on this device.`;
			case 'unsupported':
				return 'This browser has no built-in translator. Use Chrome 138 or later, or a local model.';
			default: {
				const _exhaustive: never = availability;
				return _exhaustive;
			}
		}
	});

	async function download(): Promise<void> {
		error = undefined;
		progress = { loaded: 0, total: 1 };
		try {
			const translator = await createChromeTranslator(target, (next) => (progress = next));
			translator.destroy();
			availability = 'available';
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			progress = undefined;
		}
	}
</script>

<Item.Root variant="outline" size="sm" data-language-pack={availability}>
	<Item.Content>
		<Item.Title>Japanese to {LANGUAGE_NAMES[target]}</Item.Title>
		<Item.Description>{description}</Item.Description>
		{#if progress}
			<Progress value={progress.loaded} max={progress.total} aria-label="Download progress" />
		{/if}
		{#if error}
			<p class="text-sm text-destructive">{error}</p>
		{/if}
	</Item.Content>
	<Item.Actions>
		{#if availability === 'available'}
			<Badge variant="secondary">Ready</Badge>
		{:else if availability === 'downloadable' || availability === 'downloading'}
			<Button variant="outline" size="sm" disabled={progress !== undefined} onclick={download}
				>Download</Button
			>
		{/if}
	</Item.Actions>
</Item.Root>
