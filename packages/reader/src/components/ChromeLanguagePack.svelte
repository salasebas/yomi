<script lang="ts">
	import InfoIcon from '@lucide/svelte/icons/info';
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
	import * as Popover from '@yomi/svelte-ui/components/popover';
	import { Progress } from '@yomi/svelte-ui/components/progress';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { percent } from '../format';
	import DownloadButton from './DownloadButton.svelte';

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

	let request = $state<AbortController>();
	const POLL_MS = 1000;

	$effect(() => {
		const language = target;
		const check = nano ? nanoAvailability : chromeTranslatorAvailability;
		const active = request;
		if (active) return () => active.abort();

		let disposed = false;
		let timer: ReturnType<typeof setTimeout>;
		async function refresh(): Promise<void> {
			try {
				const value = await check(language);
				if (disposed) return;
				availability = value;
				if (value === 'downloading') timer = setTimeout(refresh, POLL_MS);
			} catch (cause) {
				if (!disposed) error = cause instanceof Error ? cause.message : String(cause);
			}
		}
		void refresh();
		return () => {
			disposed = true;
			clearTimeout(timer);
			error = undefined;
			availability = undefined;
		};
	});

	const description = $derived.by(() => {
		if (request) {
			if (progress && progress.loaded >= progress.total) return 'Setting up…';
			return 'Chrome may continue after you cancel.';
		}
		if (availability === 'downloading') return 'Downloading in Chrome.';
		if (kind === 'fallback' && availability === 'downloadable') return 'Backup if Nano fails.';
		if (nano) {
			switch (availability) {
				case undefined:
					return 'Checking…';
				case 'available':
					return 'Chrome runs this model on your device.';
				case 'downloadable':
					return 'Downloads several GB.';
				case 'unavailable':
				case 'unsupported':
					return 'Unavailable in this browser.';
			}
		}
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

	async function download(): Promise<void> {
		const controller = new AbortController();
		const { signal } = controller;
		request = controller;
		error = undefined;
		downloading = true;
		try {
			function report(next: DownloadProgress): void {
				if (!signal.aborted && next.loaded > 0) progress = next;
			}
			if (nano) await downloadNano(target, report, signal);
			else {
				const translator = await createChromeTranslator(target, report, signal);
				translator.destroy();
			}
			if (!signal.aborted) availability = 'available';
		} catch (cause) {
			if (!signal.aborted) error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			if (request === controller) {
				request = undefined;
				progress = undefined;
				downloading = false;
			}
		}
	}
</script>

<Item.Root variant="outline" size="sm" data-language-pack={nano ? undefined : availability}>
	<Item.Content>
		<Item.Title
			>{title}
			{#if nano}
				<Popover.Root>
					<Popover.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								aria-label="How to set up Gemini Nano"><InfoIcon /></Button
							>
						{/snippet}
					</Popover.Trigger>
					<Popover.Content side="top" aria-label="Gemini Nano setup" collisionPadding={12}>
						<Popover.Header>
							<Popover.Title>Set up Gemini Nano</Popover.Title>
							<Popover.Description>
								{#if availability === 'unavailable' || availability === 'unsupported'}
									Use an up-to-date desktop Chrome with 22 GB free and an unmetered connection.
									Development browsers can disable Nano. Try a regular Chrome window with Yomi
									installed.
								{:else if availability === 'available'}
									Nano is ready. Use Translate again on a saved page to get a new translation.
								{:else if availability === 'downloading' || request}
									Chrome downloads Nano in the background. After a reload, click Show progress to
									see the percentage again.
								{:else}
									Click the download arrow next to Gemini Nano. When you see Ready, you can
									translate.
								{/if}
							</Popover.Description>
						</Popover.Header>
						<p>
							The separate language pack translates one bubble at a time if Nano can’t translate the
							page.
						</p>
						<Button
							variant="outline"
							size="sm"
							href="https://developer.chrome.com/docs/ai/get-started#required_hardware"
							target="_blank"
							rel="noreferrer">Chrome requirements</Button
						>
					</Popover.Content>
				</Popover.Root>
			{/if}
		</Item.Title>
		<Item.Description aria-live="polite">{description}</Item.Description>
		{#if progress && progress.loaded < progress.total}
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
		{:else if request}
			{#if progress && progress.loaded < progress.total}
				<Badge variant="secondary" class="min-w-12"
					><span class="tabular-nums">{percent(progress.loaded, progress.total)}%</span></Badge
				>
			{:else}
				<Spinner aria-label={`Preparing ${title}`} />
			{/if}
			<DownloadButton action="cancel" name={title} onclick={() => request?.abort()} />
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
