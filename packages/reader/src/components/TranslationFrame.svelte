<script lang="ts">
	import { untrack } from 'svelte';
	import BookPlusIcon from '@lucide/svelte/icons/book-plus';
	import CheckIcon from '@lucide/svelte/icons/check';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import CropIcon from '@lucide/svelte/icons/crop';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import SquareDashedIcon from '@lucide/svelte/icons/square-dashed';
	import XIcon from '@lucide/svelte/icons/x';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { innerHeight } from 'svelte/reactivity/window';
	import { isFixedInSettings, progressLabel } from '../labels';
	import { PageArea } from '../page-area.svelte';
	import { drawingOf, type PageImage, type Placement, type Rect } from '../page-image.svelte';
	import type { Reader } from '../reader.svelte';
	import BubblePanel from './BubblePanel.svelte';
	import EditLayer from './EditLayer.svelte';
	import IconButton from './IconButton.svelte';
	import Overlay from './Overlay.svelte';
	import TranslatorChoice from './TranslatorChoice.svelte';

	let {
		target,
		reader,
		hovered
	}: { target: PageImage | PageArea; reader: Reader; hovered: boolean } = $props();

	const ICON_ONLY_BELOW_WIDTH = 400;
	/** The editing column's width, `w-72`, and its gap from the image. */
	const EDIT_COLUMN_WIDTH = 288;
	const EDIT_COLUMN_GAP = 8;
	/** How far the editing column starts above the selected bubble, for the row of buttons. */
	const EDIT_COLUMN_LEAD = 48;
	/** The least height that shows the buttons and a usable part of the selected bubble's panel. */
	const EDIT_COLUMN_MIN_HEIGHT = 240;

	let addingTerm = $state(false);
	const usesGlossary = $derived(
		reader.settings.translator === 'chrome' || reader.settings.translator === 'local'
	);

	const image = $derived(target instanceof PageArea ? undefined : target);
	const translation = $derived(
		image && image.status.kind === 'done' ? image.status.translation : undefined
	);

	let editing = $state(false);
	let editLayer = $state<EditLayer>();
	let drawingBox = $state(false);
	let selectedId = $state<number>();
	let textBubbleId = $state<number>();
	const selected = $derived(translation?.find(selectedId));

	$effect(() => {
		if (!translation || target.showOriginal) editing = false;
	});

	$effect(() => {
		if (editing) return;
		drawingBox = false;
		selectedId = undefined;
		textBubbleId = undefined;
	});

	const peeked = $derived(hovered && reader.peeking && !editing);
	const showsToolbar = $derived(
		(usesGlossary && addingTerm) ||
			editing ||
			image?.confirmingDiscard ||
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
		else if (force) reader.translateAgain(target);
		else reader.translate(target);
	}

	/** Beside the image when the viewport has room, so the tools never cover a bubble. */
	const editSide = $derived.by((): 'after' | 'before' | 'inside' => {
		const start = frame.left - window.scrollX;
		const room = EDIT_COLUMN_WIDTH + 2 * EDIT_COLUMN_GAP;
		if (document.documentElement.clientWidth - (start + frame.width) >= room) return 'after';
		if (start >= room) return 'before';
		return 'inside';
	});

	let editColumnHeight = $state(0);

	const areaTop = $derived(selected?.lettering.area.y1);
	const areaBottom = $derived(selected?.lettering.area.y2);

	/** Where a height in image pixels falls inside the frame, in display pixels. */
	function toFrame(y: number): number {
		return content.top - frame.top + (y * content.height) / (translation?.page.height ?? 1);
	}

	/**
	 * How far the column starts from the top of the selected bubble, or of the image without one.
	 * Level with the bubble, or, over the image, under or above it, where there is more room. It moves
	 * from there only as far as fitting the viewport takes, clear of any bar pinned over the image,
	 * because many readers lock the page's scroll. Scrolling does not change it, so the column stays
	 * with its bubble.
	 */
	const editOffset = $derived.by(() => {
		const height = editColumnHeight;
		const side = editSide;
		const screenHeight = innerHeight.current ?? 0;
		const bubble =
			selectedId !== undefined && areaTop !== undefined && areaBottom !== undefined
				? { y1: areaTop, y2: areaBottom }
				: undefined;
		return untrack(() => {
			const covered = coveredByBars(target.placement);
			const screenTop = window.scrollY - frame.top;
			const start = Math.max(screenTop, covered.above || -Infinity) + EDIT_COLUMN_GAP;
			const end =
				Math.min(
					screenTop + screenHeight,
					covered.below ? frame.height - covered.below : Infinity
				) - EDIT_COLUMN_GAP;
			const anchor = bubble ? toFrame(bubble.y1) : 0;
			const fit = (top: number, from = start, to = end) => ({
				fromAnchor: Math.max(from, Math.min(top, to - height)) - anchor,
				maxHeight: Math.max(0, to - from)
			});
			if (!bubble) return fit(EDIT_COLUMN_GAP);
			const level = Math.max(EDIT_COLUMN_GAP, anchor - EDIT_COLUMN_LEAD);
			if (side !== 'inside') return fit(level);
			const under = Math.max(start, toFrame(bubble.y2) + EDIT_COLUMN_GAP);
			const above = Math.min(end, anchor - EDIT_COLUMN_GAP);
			if (Math.max(end - under, above - start) < EDIT_COLUMN_MIN_HEIGHT) return fit(level);
			return end - under >= above - start ? fit(under, under) : fit(above, start, above);
		});
	});

	const editColumn = $derived({
		left: {
			after: frame.width + EDIT_COLUMN_GAP,
			before: -(EDIT_COLUMN_WIDTH + EDIT_COLUMN_GAP),
			inside: frame.width - EDIT_COLUMN_WIDTH - EDIT_COLUMN_GAP
		}[editSide],
		top: (areaTop === undefined ? 0 : toFrame(areaTop)) + editOffset.fromAnchor,
		maxHeight: editOffset.maxHeight
	});

	function placeEditColumn({ left, top, maxHeight }: typeof editColumn) {
		return (node: HTMLElement) => {
			node.style.translate = `${left}px ${top}px`;
			node.style.maxHeight = `${maxHeight}px`;
			return () => {
				node.style.translate = '';
				node.style.maxHeight = '';
			};
		};
	}

	function closePanel(): void {
		selectedId = undefined;
		editLayer?.focus();
	}

	/** A page often turns on arrow keys, and cannot tell that the user is editing in the reader. */
	function keepKeysFromPage(event: KeyboardEvent): void {
		if (editing) event.stopPropagation();
	}

	function place({ left, top, width, height }: Rect) {
		return (node: HTMLElement) => {
			node.style.translate = `${left}px ${top}px`;
			node.style.width = `${width}px`;
			node.style.height = `${height}px`;
		};
	}

	/** How much of the frame's top and bottom the bars pinned over the page cover; under a pixel is rounding. */
	function coveredByBars({ frame, visible }: Placement) {
		const above = visible.top - frame.top;
		const below = frame.top + frame.height - visible.top - visible.height;
		return { above: above >= 1 ? above : 0, below: below >= 1 ? below : 0 };
	}

	/** Everything drawn over the image goes under a bar pinned over the page, as the image does. */
	function hideUnderBars(placement: Placement) {
		const { above, below } = coveredByBars(placement);
		const inset = (covered: number) => (covered > 0 ? `${covered}px` : '-100vmax');
		return (node: HTMLElement) => {
			node.style.clipPath = `inset(${inset(above)} -100vmax ${inset(below)})`;
		};
	}
</script>

<div
	class={['pointer-events-none absolute inset-s-0 inset-bs-0', editing && 'z-10']}
	data-yomi-frame={target.status.kind}
	data-yomi-area={target instanceof PageArea ? '' : undefined}
	role="presentation"
	onkeydown={keepKeysFromPage}
	onkeyup={keepKeysFromPage}
	onkeypress={keepKeysFromPage}
	{@attach place(frame)}
	{@attach hideUnderBars(target.placement)}
>
	{#if drawing && !target.showOriginal && !peeked}
		<div class={['absolute inset-0', !editing && 'overflow-hidden']}>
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
					hiddenRegion={translation?.find(textBubbleId)?.region}
				/>
				{#if image && translation && editing}
					<EditLayer
						bind:this={editLayer}
						{image}
						{translation}
						{reader}
						bind:selectedId
						bind:textBubbleId
						bind:drawing={drawingBox}
					/>
				{/if}
			</div>
		</div>
	{/if}

	{#if showsToolbar}
		<div
			class={[
				'pointer-events-none absolute flex',
				editing
					? ['inset-s-0 inset-bs-0 w-72', editSide === 'after' ? 'justify-start' : 'justify-end']
					: 'inset-x-2 inset-bs-2 justify-end'
			]}
			bind:clientHeight={editColumnHeight}
			{@attach editing && placeEditColumn(editColumn)}
		>
			<div
				class={[
					'pointer-events-auto flex flex-col gap-2 drop-shadow-md',
					editing ? 'w-full' : 'max-w-80',
					editing && editSide === 'after' ? 'items-start' : 'items-end'
				]}
			>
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
						{#if editing}
							<IconButton
								label="Add a missed bubble"
								hint="Draw a box over text Yomi missed"
								pressed={drawingBox}
								disabled={translation?.pending !== undefined}
								onclick={() => (drawingBox = !drawingBox)}
							>
								<SquareDashedIcon />
							</IconButton>
							<Button size="sm" variant="secondary" onclick={() => (editing = false)}>
								<CheckIcon />
								Done
							</Button>
						{:else if image}
							<IconButton
								label="Edit bubbles"
								disabled={target.showOriginal}
								onclick={(event) => {
									if (!event.isTrusted) return;
									addingTerm = false;
									editing = true;
								}}
							>
								<PencilIcon />
							</IconButton>
							{#if usesGlossary}
								<IconButton
									label="Add a term"
									pressed={addingTerm}
									onclick={(event) => event.isTrusted && (addingTerm = !addingTerm)}
								>
									<BookPlusIcon />
								</IconButton>
							{/if}
							<IconButton
								label="Download translation"
								disabled={image.download.kind === 'saving'}
								onclick={(event) => event.isTrusted && reader.download(image)}
							>
								{#if image.download.kind === 'saving'}
									<Spinner />
								{:else}
									<DownloadIcon />
								{/if}
							</IconButton>
						{/if}
						<IconButton
							label="Translate again"
							onclick={(event) => event.isTrusted && translate(true)}
						>
							<RotateCwIcon />
						</IconButton>
						{#if target instanceof PageArea}
							{@render close(target)}
						{/if}
					</div>
					{#if image?.confirmingDiscard}
						<Alert.Root>
							<CircleAlertIcon />
							<Alert.Title>Discard your edits?</Alert.Title>
							<Alert.Description>
								<p>Translating again replaces the bubbles you fixed by hand.</p>
								<div class="flex flex-wrap gap-1 pbs-2">
									<Button
										size="sm"
										variant="secondary"
										onclick={() => {
											image.confirmingDiscard = false;
											editLayer?.focus();
										}}
									>
										Keep edits
									</Button>
									<Button
										size="sm"
										variant="destructive"
										onclick={(event) => event.isTrusted && reader.discardEdits(image)}
									>
										Discard and translate
									</Button>
								</div>
							</Alert.Description>
						</Alert.Root>
					{/if}
					{#if editing && drawingBox && !translation?.pending}
						<Alert.Root>
							<SquareDashedIcon />
							<Alert.Description>Draw a box over the text Yomi missed.</Alert.Description>
						</Alert.Root>
					{/if}
					{#if translation?.error}
						<Alert.Root variant="destructive">
							<CircleAlertIcon />
							<Alert.Title>Could not change the bubble</Alert.Title>
							<Alert.Description>{translation.error}</Alert.Description>
						</Alert.Root>
					{/if}
					{#if image && translation && editing && selected}
						<BubblePanel
							{translation}
							bubble={selected}
							onTranslateAgain={() => {
								void reader.translateBubble(image, translation, selected);
								editLayer?.focus();
							}}
							onEditText={() => (textBubbleId = selected.id)}
							onRemoved={closePanel}
							onClose={closePanel}
						/>
					{/if}
					{#if image && translation && usesGlossary && addingTerm}
						<div
							{@attach (node) => {
								const dispose = reader.openTermForm(
									node,
									image,
									translation,
									() => (addingTerm = false)
								);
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
	<IconButton label="Close translation" onclick={() => reader.closeArea(area)}>
		<XIcon />
	</IconButton>
{/snippet}
