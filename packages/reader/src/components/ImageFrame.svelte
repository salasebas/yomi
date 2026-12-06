<script lang="ts">
	import BookPlusIcon from '@lucide/svelte/icons/book-plus';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { isFixedInSettings, progressLabel } from '../labels';
	import type { PageImage } from '../page-image.svelte';
	import type { Reader } from '../reader.svelte';
	import Overlay from './Overlay.svelte';
	import TermForm from './TermForm.svelte';

	let { image, reader, hovered }: { image: PageImage; reader: Reader; hovered: boolean } = $props();

	let addingTerm = $state(false);

	const showsToolbar = $derived(
		hovered || addingTerm || image.status.kind === 'working' || image.status.kind === 'failed'
	);

	function place(node: HTMLElement) {
		const { left, top, width, height } = image.placement;
		node.style.translate = `${left}px ${top}px`;
		node.style.width = `${width}px`;
		node.style.height = `${height}px`;
	}
</script>

<div
	class="pointer-events-none absolute inset-s-0 inset-bs-0"
	data-yomi-frame={image.status.kind}
	{@attach place}
>
	{#if image.status.kind === 'done' && !image.showOriginal}
		<Overlay
			page={image.status.page}
			patches={image.status.patches}
			width={image.placement.width}
			height={image.placement.height}
			fontUrl={reader.fontUrl}
		/>
	{/if}

	{#if showsToolbar}
		<div
			class="pointer-events-auto absolute inset-e-2 inset-bs-2 flex max-w-80 flex-col items-end gap-2 drop-shadow-md"
		>
			{#if image.status.kind === 'idle'}
				<Button size="sm" onclick={() => reader.translate(image)}>
					<LanguagesIcon />
					Translate
				</Button>
			{:else if image.status.kind === 'working'}
				<Button size="sm" variant="secondary" disabled>
					<Spinner />
					{progressLabel(image.status.progress)}
				</Button>
			{:else if image.status.kind === 'done'}
				<div class="flex gap-1">
					<Button
						size="sm"
						variant="secondary"
						aria-pressed={image.showOriginal}
						onclick={() => (image.showOriginal = !image.showOriginal)}
					>
						{#if image.showOriginal}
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
						aria-label="Add a term"
						title="Add a term"
						aria-pressed={addingTerm}
						onclick={() => (addingTerm = !addingTerm)}
					>
						<BookPlusIcon />
					</Button>
					<Button
						size="icon-sm"
						variant="secondary"
						aria-label="Translate again"
						title="Translate again"
						onclick={() => reader.translate(image, true)}
					>
						<RotateCwIcon />
					</Button>
				</div>
				{#if addingTerm}
					<TermForm
						page={image.status.page}
						site={reader.site}
						onSave={async (term) => {
							await reader.addTerm(image, term);
							addingTerm = false;
						}}
						onCancel={() => (addingTerm = false)}
					/>
				{/if}
			{:else}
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
