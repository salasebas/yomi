<script lang="ts">
	import { LANGUAGE_NAMES, type TargetLanguage } from '@yomi/engine';
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { Progress } from '@yomi/svelte-ui/components/progress';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { ChromePack } from '../chrome-pack.svelte';
	import { percent } from '../format';
	import DownloadButton from './DownloadButton.svelte';

	let {
		target,
		downloading = $bindable(false)
	}: {
		target: TargetLanguage;
		downloading?: boolean;
	} = $props();

	const title = $derived(`Japanese to ${LANGUAGE_NAMES[target]}`);
	const pack = new ChromePack(
		() => 'language',
		() => target
	);
	const availability = $derived(pack.availability);
	const progress = $derived(pack.progress);

	const description = $derived.by(() => {
		if (pack.requested) {
			if (progress && progress.loaded >= progress.total) return 'Setting up…';
			return 'Chrome may continue after you cancel.';
		}
		if (availability === 'downloading') return 'Downloading in Chrome.';
		switch (availability) {
			case undefined:
				return 'Checking…';
			case 'available':
				return 'Installed. Chrome translates offline on this device.';
			case 'downloadable':
				return 'Chrome downloads this language pack once, then translates offline.';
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

	const download = (): void => void pack.download();

	$effect(() => {
		downloading = pack.requested;
		return () => (downloading = false);
	});
</script>

<Item.Root variant="outline" size="sm" data-language-pack={availability}>
	<Item.Content>
		<Item.Title>{title}</Item.Title>
		<Item.Description aria-live="polite">{description}</Item.Description>
		{#if progress && progress.loaded < progress.total}
			<Progress
				value={progress.loaded}
				max={progress.total}
				aria-label={`${title} download progress`}
			/>
		{/if}
		{#if pack.error}
			<p class="text-sm text-destructive">{pack.error}</p>
		{/if}
	</Item.Content>
	<Item.Actions>
		{#if availability === 'available'}
			<Badge variant="secondary">Ready</Badge>
		{:else if pack.requested}
			{#if progress && progress.loaded < progress.total}
				<Badge variant="secondary" class="min-w-12"
					><span class="tabular-nums">{percent(progress.loaded, progress.total)}%</span></Badge
				>
			{:else}
				<Spinner aria-label={`Preparing ${title}`} />
			{/if}
			<DownloadButton action="cancel" name={title} onclick={() => pack.cancel()} />
		{:else if availability === 'downloading'}
			<Button
				variant="outline"
				size="sm"
				aria-label={`Show progress for ${title}`}
				onclick={download}>Show progress</Button
			>
		{:else if availability === 'downloadable'}
			<DownloadButton action="download" name={title} onclick={download} />
		{/if}
	</Item.Actions>
</Item.Root>
