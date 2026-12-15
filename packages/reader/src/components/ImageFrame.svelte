<script lang="ts">
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { isFixedInSettings, progressLabel } from '../labels';
	import type { PageImage, Rect } from '../page-image.svelte';
	import type { Reader } from '../reader.svelte';
	import Overlay from './Overlay.svelte';
	import TranslatorChoice from './TranslatorChoice.svelte';

	let { image, reader, hovered }: { image: PageImage; reader: Reader; hovered: boolean } = $props();

	const ICON_ONLY_BELOW_WIDTH = 400;

	const showsToolbar = $derived(
		(hovered && reader.settings.hoverButtons) ||
			image.status.kind === 'working' ||
			image.status.kind === 'failed' ||
			image.download.kind !== 'idle'
	);

	const drawing = $derived(
		image.status.kind === 'done'
			? image.status
			: image.status.kind === 'working'
				? image.status.drawing
				: undefined
	);

	const content = $derived(image.placement.content);
	const visible = $derived(image.placement.visible);
	const iconOnly = $derived(visible.width < ICON_ONLY_BELOW_WIDTH);
	const size = $derived(iconOnly ? 'icon-sm' : 'sm');
	const label = $derived(iconOnly ? 'sr-only' : undefined);

	function place({ left, top, width, height }: Rect) {
		return (node: HTMLElement) => {
			node.style.translate = `${left}px ${top}px`;
			node.style.width = `${width}px`;
			node.style.height = `${height}px`;
		};
	}
</script>

<div
	class="pointer-events-none absolute inset-s-0 inset-bs-0"
	data-yomi-frame={image.status.kind}
	{@attach place(visible)}
>
	{#if drawing && !image.showOriginal}
		<div class="absolute inset-0 overflow-hidden">
			<div
				class="absolute inset-s-0 inset-bs-0"
				{@attach place({
					...content,
					left: content.left - visible.left,
					top: content.top - visible.top
				})}
			>
				<Overlay
					page={drawing.page}
					patches={drawing.patches}
					width={content.width}
					height={content.height}
					fontUrl={reader.fontUrl}
				/>
			</div>
		</div>
	{/if}

	{#if showsToolbar}
		<div class="pointer-events-none absolute inset-x-2 inset-bs-2 flex justify-end">
			<div class="pointer-events-auto flex max-w-80 flex-col items-end gap-2 drop-shadow-md">
				{#if image.status.kind === 'idle'}
					<Button
						{size}
						title={iconOnly ? 'Translate' : undefined}
						onclick={(event) => event.isTrusted && reader.translate(image)}
					>
						<LanguagesIcon />
						<span class={label}>Translate</span>
					</Button>
				{:else if image.status.kind === 'working'}
					<Button size="sm" variant="secondary" disabled>
						<Spinner />
						<span class="tabular-nums">{progressLabel(image.status.progress)}</span>
					</Button>
				{:else if image.status.kind === 'done'}
					{@const toggle = image.showOriginal ? 'Translation' : 'Original'}
					{#if image.download.kind === 'failed'}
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
							aria-pressed={image.showOriginal}
							onclick={() => (image.showOriginal = !image.showOriginal)}
						>
							{#if image.showOriginal}
								<EyeIcon />
							{:else}
								<EyeOffIcon />
							{/if}
							<span class={label}>{toggle}</span>
						</Button>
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
						<Button
							size="icon-sm"
							variant="secondary"
							aria-label="Translate again"
							title="Translate again"
							onclick={(event) => event.isTrusted && reader.translate(image, true)}
						>
							<RotateCwIcon />
						</Button>
					</div>
				{:else if image.status.error.code === 'chrome-translator-unsupported'}
					<TranslatorChoice
						translators={reader.translators}
						reason={image.status.error.message}
						onChoose={(translator) => reader.chooseTranslator(translator)}
					/>
				{:else}
					<Alert.Root variant="destructive">
						<CircleAlertIcon />
						<Alert.Title>Could not translate</Alert.Title>
						<Alert.Description>{image.status.error.message}</Alert.Description>
					</Alert.Root>
					<div class="flex gap-1">
						{#if isFixedInSettings(image.status.error.code)}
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
							onclick={(event) => event.isTrusted && reader.translate(image)}
						>
							<RotateCwIcon />
							<span class={label}>Try again</span>
						</Button>
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>
