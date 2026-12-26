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
	import { prefersReducedMotion } from 'svelte/motion';
	import { scale } from 'svelte/transition';
	import { isFixedInSettings, progressLabel, workingLabel } from '../labels';
	import { PageArea } from '../page-area.svelte';
	import { drawingOf, type PageImage, type Placement, type Rect } from '../page-image.svelte';
	import type { Reader } from '../reader.svelte';
	import MoreActions, { type Action } from './MoreActions.svelte';
	import Overlay from './Overlay.svelte';
	import TranslatorChoice from './TranslatorChoice.svelte';

	let {
		target,
		reader,
		hovered
	}: { target: PageImage | PageArea; reader: Reader; hovered: boolean } = $props();

	const ICON_ONLY_BELOW_WIDTH = 400;

	let addingTerm = $state(false);
	let menuOpen = $state(false);
	const offersTerms = $derived(
		reader.settings.termButton &&
			(reader.settings.translator === 'chrome' || reader.settings.translator === 'local')
	);

	const image = $derived(target instanceof PageArea ? undefined : target);
	const peeked = $derived(hovered && reader.peeking);
	const showsToolbar = $derived(
		menuOpen ||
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

	const actions = $derived.by((): Action[] => {
		const again = { label: 'Retranslate', icon: RotateCwIcon, run: () => translate(true) };
		if (!image) return [again];
		return [
			...(offersTerms
				? [
						{
							label: 'Add a term',
							icon: BookPlusIcon,
							pressed: addingTerm,
							run: () => (addingTerm = !addingTerm)
						}
					]
				: []),
			...(reader.settings.downloadButton || image.download.kind === 'saving'
				? [
						{
							label: 'Download',
							icon: DownloadIcon,
							busy: image.download.kind === 'saving',
							run: () => void reader.download(image)
						}
					]
				: []),
			again
		];
	});

	const fadeIn = $derived({
		start: 1,
		opacity: 0.5,
		duration: prefersReducedMotion.current ? 0 : 150
	});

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

	/** Leaves out the parts of this translation that areas on top of it translate themselves. */
	function leaveOut(areas: readonly Rect[]) {
		return (node: HTMLElement) => {
			const layer = 'linear-gradient(#000 0 0)';
			const holes = areas.map(
				(area) =>
					`${layer} ${area.left - frame.left}px ${area.top - frame.top}px / ${area.width}px ${area.height}px no-repeat`
			);
			node.style.mask = holes.length > 0 ? [layer, ...holes].join(', ') : '';
			node.style.maskComposite =
				holes.length > 0 ? ['subtract', ...holes.map(() => 'add')].join(', ') : '';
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
	class={['pointer-events-none absolute inset-s-0 inset-bs-0', menuOpen && 'z-10']}
	data-yomi-frame={target.status.kind}
	data-yomi-area={target instanceof PageArea ? '' : undefined}
	{@attach place(frame)}
	{@attach hideUnderBars(target.placement)}
>
	{#if drawing && !target.showOriginal && !peeked}
		<div class="absolute inset-0 overflow-hidden" {@attach leaveOut(reader.areasOver(target))}>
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
					{@const { progress } = target.status}
					{@const spinnerOnly = iconOnly && progress.kind !== 'download'}
					<div title={progressLabel(progress)} in:scale={fadeIn}>
						<Button
							size={spinnerOnly ? 'icon-sm' : 'sm'}
							variant="secondary"
							class="pointer-events-none"
							aria-label={progressLabel(progress)}
							aria-disabled="true"
							tabindex={-1}
						>
							<Spinner aria-hidden="true" />
							{#if !spinnerOnly}
								<span class="tabular-nums">{workingLabel(progress)}</span>
							{/if}
						</Button>
					</div>
				{:else if target.status.kind === 'done'}
					{@const toggle = target.showOriginal ? 'Translation' : 'Original'}
					{#if image?.download.kind === 'failed'}
						<Alert.Root variant="destructive">
							<CircleAlertIcon />
							<Alert.Title>Could not download</Alert.Title>
							<Alert.Description>{image.download.message}</Alert.Description>
						</Alert.Root>
					{/if}
					<div class="flex gap-1" in:scale={fadeIn}>
						<Button
							{size}
							variant="secondary"
							title={toggle + ' · ' + target.status.translationLabel}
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
						{#if iconOnly && actions.length > 1}
							<MoreActions {actions} bind:open={menuOpen} />
						{:else}
							{#each actions as action (action.label)}
								<Button
									size="icon-sm"
									variant="secondary"
									aria-label={action.label}
									title={action.label}
									aria-pressed={action.pressed}
									disabled={action.busy}
									onclick={(event) => event.isTrusted && action.run()}
								>
									{#if action.busy}
										<Spinner />
									{:else}
										<action.icon />
									{/if}
								</Button>
							{/each}
						{/if}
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
