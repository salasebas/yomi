<script lang="ts">
	import BookPlusIcon from '@lucide/svelte/icons/book-plus';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import CropIcon from '@lucide/svelte/icons/crop';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import XIcon from '@lucide/svelte/icons/x';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { isFixedInSettings, progressLabel } from '../labels';
	import { PageArea } from '../page-area.svelte';
	import { drawingOf, type PageImage, type Placement, type Rect } from '../page-image.svelte';
	import type { Reader } from '../reader.svelte';
	import Overlay from './Overlay.svelte';
	import TranslatorChoice from './TranslatorChoice.svelte';

	let {
		target,
		reader,
		hovered
	}: { target: PageImage | PageArea; reader: Reader; hovered: boolean } = $props();

	const ICON_ONLY_BELOW_WIDTH = 400;

	let addingTerm = $state(false);
	const offersTerms = $derived(
		reader.settings.termButton &&
			(reader.settings.translator === 'chrome' || reader.settings.translator === 'local')
	);

	const image = $derived(target instanceof PageArea ? undefined : target);
	const peeked = $derived(hovered && reader.peeking);
	const showsToolbar = $derived(
		(offersTerms && addingTerm) ||
			(hovered && (!image || reader.settings.hoverButtons)) ||
			target.status.kind === 'working' ||
			target.status.kind === 'failed' ||
			(image && image.download.kind !== 'idle')
	);

	const drawing = $derived(drawingOf(target.status));

	const content = $derived(target.placement.content);
	const frame = $derived(target.placement.frame);
	const iconOnly = $derived(frame.width < ICON_ONLY_BELOW_WIDTH);
	const size = $derived(iconOnly ? 'icon-sm' : 'sm');
	const label = $derived(iconOnly ? 'sr-only' : undefined);

	function translate(force = false): void {
		if (target instanceof PageArea) void reader.translateAreaAgain(target);
		else reader.translate(target, force);
	}

	function place({ left, top, width, height }: Rect) {
		return (node: HTMLElement) => {
			node.style.translate = `${left}px ${top}px`;
			node.style.width = `${width}px`;
			node.style.height = `${height}px`;
		};
	}

	/** Everything drawn over the image goes under a bar pinned over the page, as the image does. */
	function hideUnderBars({ frame, visible }: Placement) {
		const above = visible.top - frame.top;
		const below = frame.top + frame.height - visible.top - visible.height;
		const inset = (covered: number) => (covered >= 1 ? `${covered}px` : '-100vmax');
		return (node: HTMLElement) => {
			node.style.clipPath = `inset(${inset(above)} -100vmax ${inset(below)})`;
		};
	}
</script>

<div
	class="pointer-events-none absolute inset-s-0 inset-bs-0"
	data-yomi-frame={target.status.kind}
	data-yomi-area={target instanceof PageArea ? '' : undefined}
	{@attach place(frame)}
	{@attach hideUnderBars(target.placement)}
>
	{#if drawing && !target.showOriginal && !peeked}
		<div class="absolute inset-0 overflow-hidden">
			<div
				class="absolute inset-s-0 inset-bs-0"
				{@attach place({
					...content,
					left: content.left - frame.left,
					top: content.top - frame.top
				})}
			>
				<Overlay
					page={drawing.page}
					patches={drawing.patches}
					width={content.width}
					height={content.height}
					fontUrl={reader.fontUrl}
					lettering={reader.settings.lettering}
					targetLanguage={drawing.targetLanguage}
				/>
			</div>
		</div>
	{/if}

	{#if showsToolbar}
		<div class="pointer-events-none absolute inset-x-2 inset-bs-2 flex justify-end">
			<div class="pointer-events-auto flex max-w-80 flex-col items-end gap-2 drop-shadow-md">
				{#if target.status.kind === 'idle'}
					<Button
						{size}
						title={iconOnly ? 'Translate' : undefined}
						onclick={(event) => event.isTrusted && translate()}
					>
						<LanguagesIcon />
						<span class={label}>Translate</span>
					</Button>
				{:else if target.status.kind === 'working'}
					<Button size="sm" variant="secondary" disabled>
						<Spinner />
						<span class="tabular-nums">{progressLabel(target.status.progress)}</span>
					</Button>
				{:else if target.status.kind === 'done'}
					{@const toggle = target.showOriginal ? 'Translation' : 'Original'}
					{#if image?.download.kind === 'failed'}
						<Alert.Root variant="destructive">
							<CircleAlertIcon />
							<Alert.Title>Could not download</Alert.Title>
							<Alert.Description>{image.download.message}</Alert.Description>
						</Alert.Root>
					{/if}
					<div class="flex gap-1">
						<Button
							{size}
							variant="secondary"
							title={iconOnly ? toggle : undefined}
							aria-pressed={target.showOriginal}
							onclick={() => (target.showOriginal = !target.showOriginal)}
						>
							{#if target.showOriginal}
								<EyeIcon />
							{:else}
								<EyeOffIcon />
							{/if}
							<span class={label}>{toggle}</span>
						</Button>
						{#if image}
							{#if offersTerms}
								<Button
									size="icon-sm"
									variant="secondary"
									aria-label="Add a term"
									title="Add a term"
									aria-pressed={addingTerm}
									onclick={(event) => event.isTrusted && (addingTerm = !addingTerm)}
								>
									<BookPlusIcon />
								</Button>
							{/if}
							{#if reader.settings.downloadButton || image.download.kind === 'saving'}
								<Button
									size="icon-sm"
									variant="secondary"
									aria-label="Download translation"
									title="Download translation"
									disabled={image.download.kind === 'saving'}
									onclick={(event) => event.isTrusted && reader.download(image)}
								>
									{#if image.download.kind === 'saving'}
										<Spinner />
									{:else}
										<DownloadIcon />
									{/if}
								</Button>
							{/if}
						{/if}
						<Button
							size="icon-sm"
							variant="secondary"
							aria-label="Translate again"
							title="Translate again"
							onclick={(event) => event.isTrusted && translate(true)}
						>
							<RotateCwIcon />
						</Button>
						{#if target instanceof PageArea}
							{@render close(target)}
						{/if}
					</div>
					{#if image && offersTerms && addingTerm}
						{@const page = target.status.page}
						<div
							{@attach (node) => {
								const dispose = reader.openTermForm(node, image, page, () => (addingTerm = false));
								return () => {
									addingTerm = false;
									dispose();
								};
							}}
						></div>
					{/if}
				{:else if target.status.error.code === 'chrome-translator-unsupported'}
					<TranslatorChoice
						translators={reader.translators}
						reason={target.status.error.message}
						onChoose={(translator) => reader.chooseTranslator(translator)}
					/>
					{#if target instanceof PageArea}
						{@render close(target)}
					{/if}
				{:else}
					{@const unreadable = image && target.status.error.code === 'image-unreadable'}
					<Alert.Root variant="destructive">
						<CircleAlertIcon />
						<Alert.Title>
							{unreadable ? 'Yomi cannot read this image' : 'Could not translate'}
						</Alert.Title>
						<Alert.Description>
							<p>{target.status.error.message}</p>
							{#if unreadable}
								<p>Select its area instead, and Yomi translates what the screen shows.</p>
							{/if}
						</Alert.Description>
					</Alert.Root>
					<div class="flex gap-1">
						{#if unreadable}
							<Button
								{size}
								variant="secondary"
								title={iconOnly ? 'Select area' : undefined}
								onclick={(event) => event.isTrusted && reader.selectArea()}
							>
								<CropIcon />
								<span class={label}>Select area</span>
							</Button>
						{:else if isFixedInSettings(target.status.error.code)}
							<Button
								{size}
								variant="secondary"
								title={iconOnly ? 'Settings' : undefined}
								onclick={(event) => event.isTrusted && reader.openSettings()}
							>
								<SettingsIcon />
								<span class={label}>Settings</span>
							</Button>
						{/if}
						<Button
							{size}
							variant="secondary"
							title={iconOnly ? 'Try again' : undefined}
							onclick={(event) => event.isTrusted && translate()}
						>
							<RotateCwIcon />
							<span class={label}>Try again</span>
						</Button>
						{#if target instanceof PageArea}
							{@render close(target)}
						{/if}
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>

{#snippet close(area: PageArea)}
	<Button
		size="icon-sm"
		variant="secondary"
		aria-label="Close translation"
		title="Close translation"
		onclick={() => reader.closeArea(area)}
	>
		<XIcon />
	</Button>
{/snippet}
