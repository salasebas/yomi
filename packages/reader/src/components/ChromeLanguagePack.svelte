<script lang="ts">
	import {
		chromeTranslatorAvailability,
		createChromeTranslator,
		downloadNano,
		nanoAvailability,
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
		kind = 'language',
		downloading = $bindable(false)
	}: {
		kind?: 'language' | 'nano' | 'fallback';
		target: TargetLanguage;
		downloading?: boolean;
	} = $props();

	const nano = $derived(kind === 'nano');
	const title = $derived(nano ? 'Gemini Nano' : `Japanese to ${LANGUAGE_NAMES[target]}`);
	let availability = $state<ChromeTranslatorAvailability | undefined>();
	let progress = $state<DownloadProgress | undefined>();
	let error = $state<string | undefined>();

	const POLL_MS = 1000;

	function check(language: TargetLanguage): void {
		const checkAvailability = nano ? nanoAvailability : chromeTranslatorAvailability;
		void checkAvailability(language).then((value) => {
			if (language === target) availability = value;
		});
	}

	$effect(() => {
		error = undefined;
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
		if (kind === 'fallback' && availability === 'downloadable') return 'Backup if Nano fails.';
		if (nano) {
			switch (availability) {
				case undefined:
					return 'Checking…';
				case 'available':
					return 'Chrome runs this model on your device.';
				case 'downloadable':
					return 'Several GB. Keep open.';
				case 'downloading':
					return 'Chrome is downloading Gemini Nano.';
				case 'unavailable':
				case 'unsupported':
					return 'Unavailable here. Choose another translator.';
			}
		}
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
			function report(next: DownloadProgress): void {
				progress = next;
			}
			if (nano) await downloadNano(target, report);
			else {
				const translator = await createChromeTranslator(target, report);
				translator.destroy();
			}
			availability = 'available';
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			progress = undefined;
			downloading = false;
		}
	}
</script>

<Item.Root variant="outline" size="sm" data-language-pack={nano ? undefined : availability}>
	<Item.Content>
		<Item.Title>{title}</Item.Title>
		<Item.Description>{description}</Item.Description>
		{#if progress}
			<Progress
				value={progress.loaded}
				max={progress.total}
				aria-label={`${title} download progress`}
			/>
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
			<Spinner aria-label={`Downloading ${title}`} />
		{:else if availability === 'downloadable'}
			<Button variant="outline" size="sm" aria-label={`Download ${title}`} onclick={download}
				>Download</Button
			>
		{/if}
	</Item.Actions>
</Item.Root>
