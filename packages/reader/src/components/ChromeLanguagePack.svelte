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
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { percent } from '../format';

	let {
		target,
		downloading = $bindable(false)
	}: { target: TargetLanguage; downloading?: boolean } = $props();

	let availability = $state<ChromeTranslatorAvailability | undefined>();
	let progress = $state<DownloadProgress | undefined>();
	let error = $state<string | undefined>();

	const POLL_MS = 1000;

	function check(language: TargetLanguage): void {
		void chromeTranslatorAvailability(language).then((value) => {
			if (language === target) availability = value;
		});
	}

	$effect(() => {
		availability = undefined;
		check(target);
	});

	$effect(() => {
		if (availability !== 'downloading' || progress) return;
		const language = target;
		const timer = setInterval(() => check(language), POLL_MS);
		return () => clearInterval(timer);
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
		downloading = true;
		try {
			const translator = await createChromeTranslator(target, (next) => (progress = next));
			translator.destroy();
			availability = 'available';
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			progress = undefined;
			downloading = false;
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
		{:else if progress}
			<Badge variant="secondary" class="min-w-12"
				><span class="tabular-nums">{percent(progress.loaded, progress.total)}%</span></Badge
			>
		{:else if availability === 'downloading'}
			<Spinner aria-label="Downloading" />
		{:else if availability === 'downloadable'}
			<Button variant="outline" size="sm" onclick={download}>Download</Button>
		{/if}
	</Item.Actions>
</Item.Root>
