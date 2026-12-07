<script lang="ts">
	import CheckIcon from '@lucide/svelte/icons/check';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import SquareDashedIcon from '@lucide/svelte/icons/square-dashed';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { isFixedInSettings, progressLabel } from '../labels';
	import type { PageImage } from '../page-image.svelte';
	import type { Reader } from '../reader.svelte';
	import BubblePanel from './BubblePanel.svelte';
	import EditLayer from './EditLayer.svelte';
	import Overlay from './Overlay.svelte';

	let { image, reader, hovered }: { image: PageImage; reader: Reader; hovered: boolean } = $props();

	/** The editing column's width, `w-72`, and its gap from the image. */
	const EDIT_COLUMN_WIDTH = 288;
	const EDIT_COLUMN_GAP = 8;
	/** How far the editing column starts above the selected bubble, for the row of buttons. */
	const EDIT_COLUMN_LEAD = 48;

	let editing = $state(false);
	let drawing = $state(false);
	let selectedId = $state<number>();
	let textBubbleId = $state<number>();
	let confirmingDiscard = $state(false);

	const translation = $derived(image.status.kind === 'done' ? image.status.translation : undefined);
	const selected = $derived(selectedId === undefined ? undefined : translation?.find(selectedId));
	const showsToolbar = $derived(
		hovered ||
			editing ||
			confirmingDiscard ||
			image.status.kind === 'working' ||
			image.status.kind === 'failed'
	);

	$effect(() => {
		if (translation) return;
		editing = false;
		confirmingDiscard = false;
	});

	$effect(() => {
		if (editing) return;
		drawing = false;
		selectedId = undefined;
		textBubbleId = undefined;
	});

	function place(node: HTMLElement) {
		const { left, top, width, height } = image.placement;
		node.style.translate = `${left}px ${top}px`;
		node.style.width = `${width}px`;
		node.style.height = `${height}px`;
	}

	/** Beside the image when the viewport has room, so the tools never cover a bubble. */
	const editSide = $derived.by((): 'after' | 'before' | 'inside' => {
		const { left, width } = image.placement;
		const start = left - window.scrollX;
		const room = EDIT_COLUMN_WIDTH + 2 * EDIT_COLUMN_GAP;
		if (document.documentElement.clientWidth - (start + width) >= room) return 'after';
		if (start >= room) return 'before';
		return 'inside';
	});

	/**
	 * Beside the image, level with the selected bubble so the tools stay next to it on a long strip.
	 * Over the image, at its top, so the tools never sit on the selected bubble.
	 */
	function placeEditColumn(node: HTMLElement) {
		if (!editing || !translation) {
			node.style.insetInlineStart = '';
			node.style.insetBlockStart = '';
			return;
		}
		const { width, height } = image.placement;
		const offsets = {
			after: width + EDIT_COLUMN_GAP,
			before: -(EDIT_COLUMN_WIDTH + EDIT_COLUMN_GAP),
			inside: width - EDIT_COLUMN_WIDTH - EDIT_COLUMN_GAP
		};
		const beside = editSide !== 'inside' && selected;
		const bubbleTop = beside ? (selected.lettering.area.y1 * height) / translation.height : 0;
		node.style.insetInlineStart = `${offsets[editSide]}px`;
		node.style.insetBlockStart = `${Math.max(EDIT_COLUMN_GAP, bubbleTop - EDIT_COLUMN_LEAD)}px`;
	}

	function toggleOriginal(): void {
		image.showOriginal = !image.showOriginal;
		if (image.showOriginal) editing = false;
	}

	function translateAgain(): void {
		if (translation?.edited && !confirmingDiscard) {
			confirmingDiscard = true;
			return;
		}
		confirmingDiscard = false;
		void reader.translate(image, true);
	}
</script>

<div
	class="pointer-events-none absolute inset-s-0 inset-bs-0"
	data-yomi-frame={image.status.kind}
	{@attach place}
>
	{#if translation && !image.showOriginal}
		<Overlay
			{translation}
			width={image.placement.width}
			height={image.placement.height}
			fontUrl={reader.fontUrl}
			hiddenBubbleId={textBubbleId}
		/>
		{#if editing}
			<EditLayer {image} {translation} {reader} bind:selectedId bind:textBubbleId bind:drawing />
		{/if}
	{/if}

	{#if showsToolbar}
		<div
			class={[
				'pointer-events-auto flex flex-col gap-2 drop-shadow-md',
				editing
					? ['absolute w-72', editSide === 'after' ? 'items-start' : 'items-end']
					: 'absolute inset-e-2 inset-bs-2 max-w-80 items-end'
			]}
			{@attach placeEditColumn}
		>
			{#if image.status.kind === 'idle'}
				<Button size="sm" onclick={() => reader.translate(image)}>
					<LanguagesIcon />
					Translate
				</Button>
			{:else if image.status.kind === 'working'}
				<Button size="sm" variant="secondary" disabled>
					<Spinner />
					<span class="tabular-nums">{progressLabel(image.status.progress)}</span>
				</Button>
			{:else if translation}
				<div class="flex gap-1">
					<Button
						size="sm"
						variant="secondary"
						aria-pressed={image.showOriginal}
						onclick={toggleOriginal}
					>
						{#if image.showOriginal}
							<EyeIcon />
							Translation
						{:else}
							<EyeOffIcon />
							Original
						{/if}
					</Button>
					{#if editing}
						<Button
							size="icon-sm"
							variant="secondary"
							aria-label="Add a missed bubble"
							title="Draw a box over text Yomi missed"
							aria-pressed={drawing}
							disabled={translation.pending !== undefined}
							onclick={() => (drawing = !drawing)}
						>
							<SquareDashedIcon />
						</Button>
						<Button size="sm" variant="secondary" onclick={() => (editing = false)}>
							<CheckIcon />
							Done
						</Button>
					{:else}
						<Button
							size="icon-sm"
							variant="secondary"
							aria-label="Edit bubbles"
							title="Edit bubbles"
							disabled={image.showOriginal}
							onclick={() => (editing = true)}
						>
							<PencilIcon />
						</Button>
					{/if}
					<Button
						size="icon-sm"
						variant="secondary"
						aria-label="Translate again"
						title="Translate again"
						onclick={translateAgain}
					>
						<RotateCwIcon />
					</Button>
				</div>
				{#if confirmingDiscard}
					<Alert.Root>
						<CircleAlertIcon />
						<Alert.Title>Discard your edits?</Alert.Title>
						<Alert.Description>
							Translating again replaces the bubbles you fixed by hand.
						</Alert.Description>
					</Alert.Root>
					<div class="flex gap-1">
						<Button size="sm" variant="secondary" onclick={() => (confirmingDiscard = false)}>
							Keep edits
						</Button>
						<Button size="sm" variant="destructive" onclick={translateAgain}>
							Discard and translate
						</Button>
					</div>
				{/if}
				{#if editing && drawing}
					<Alert.Root>
						<SquareDashedIcon />
						<Alert.Description>Draw a box over the text Yomi missed.</Alert.Description>
					</Alert.Root>
				{/if}
				{#if translation.error}
					<Alert.Root variant="destructive">
						<CircleAlertIcon />
						<Alert.Title>Could not change the bubble</Alert.Title>
						<Alert.Description>{translation.error}</Alert.Description>
					</Alert.Root>
				{/if}
				{#if editing && selected}
					<BubblePanel
						{translation}
						bubble={selected}
						{reader}
						onEditText={() => (textBubbleId = selected.id)}
						onRemoved={() => (selectedId = undefined)}
					/>
				{/if}
			{:else if image.status.kind === 'failed'}
				<Alert.Root variant="destructive">
					<CircleAlertIcon />
					<Alert.Title>Could not translate</Alert.Title>
					<Alert.Description>{image.status.error.message}</Alert.Description>
				</Alert.Root>
				<div class="flex gap-1">
					{#if isFixedInSettings(image.status.error.code)}
						<Button size="sm" variant="secondary" onclick={() => reader.openSettings()}>
							<SettingsIcon />
							Settings
						</Button>
					{/if}
					<Button size="sm" variant="secondary" onclick={() => reader.translate(image)}>
						<RotateCwIcon />
						Try again
					</Button>
				</div>
			{/if}
		</div>
	{/if}
</div>
