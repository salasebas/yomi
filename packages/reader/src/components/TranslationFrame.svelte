<script lang="ts">
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import CropIcon from '@lucide/svelte/icons/crop';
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
	import type { PageImage } from '../page-image.svelte';
	import type { Reader } from '../reader.svelte';
	import Overlay from './Overlay.svelte';

	let {
		target,
		reader,
		hovered
	}: { target: PageImage | PageArea; reader: Reader; hovered: boolean } = $props();

	const showsToolbar = $derived(
		hovered || target.status.kind === 'working' || target.status.kind === 'failed'
	);

	function translateAgain(): void {
		if (target instanceof PageArea) void reader.translateAreaAgain(target);
		else void reader.translate(target, 'refresh');
	}

	function tryAgain(): void {
		if (target instanceof PageArea) void reader.translateAreaAgain(target);
		else void reader.translate(target);
	}

	function place(node: HTMLElement) {
		const { left, top, width, height } = target.placement;
		node.style.translate = `${left}px ${top}px`;
		node.style.width = `${width}px`;
		node.style.height = `${height}px`;
	}
</script>

<div
	class="pointer-events-none absolute inset-s-0 inset-bs-0"
	data-yomi-frame={target.status.kind}
	data-yomi-area={target instanceof PageArea ? '' : undefined}
	{@attach place}
>
	{#if target.status.kind === 'done' && !target.showOriginal}
		<Overlay
			page={target.status.page}
			patches={target.status.patches}
			width={target.placement.width}
			height={target.placement.height}
			fontUrl={reader.fontUrl}
		/>
	{/if}

	{#if showsToolbar}
		<div
			class="pointer-events-auto absolute inset-e-2 inset-bs-2 flex max-w-80 flex-col items-end gap-2 drop-shadow-md"
		>
			{#if target.status.kind === 'idle'}
				<Button size="sm" onclick={tryAgain}>
					<LanguagesIcon />
					Translate
				</Button>
			{:else if target.status.kind === 'working'}
				<Button size="sm" variant="secondary" disabled>
					<Spinner />
					{progressLabel(target.status.progress)}
				</Button>
			{:else if target.status.kind === 'done'}
				<div class="flex gap-1">
					<Button
						size="sm"
						variant="secondary"
						aria-pressed={target.showOriginal}
						onclick={() => (target.showOriginal = !target.showOriginal)}
					>
						{#if target.showOriginal}
							<EyeIcon />
							Translation
						{:else}
							<EyeOffIcon />
							Original
						{/if}
					</Button>
					<Button
						size="icon-sm"
						variant="secondary"
						aria-label="Translate again"
						title="Translate again"
						onclick={translateAgain}
					>
						<RotateCwIcon />
					</Button>
					{#if target instanceof PageArea}
						{@render close(target)}
					{/if}
				</div>
			{:else}
				{@const unreadable = target.status.error.code === 'image-unreadable'}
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
						<Button size="sm" variant="secondary" onclick={() => void reader.selectArea()}>
							<CropIcon />
							Select area
						</Button>
					{:else if isFixedInSettings(target.status.error.code)}
						<Button size="sm" variant="secondary" onclick={() => reader.openSettings()}>
							<SettingsIcon />
							Settings
						</Button>
					{/if}
					<Button size="sm" variant="secondary" onclick={tryAgain}>
						<RotateCwIcon />
						Try again
					</Button>
					{#if target instanceof PageArea}
						{@render close(target)}
					{/if}
				</div>
			{/if}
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
