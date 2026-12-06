<script lang="ts">
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import { ReaderLayer, type PageImage, type Reader } from '@yomi/reader';
	import * as DropdownMenu from '@yomi/svelte-ui/components/dropdown-menu';
	import { commandFor } from '../../playground/shortcuts';

	let { reader }: { reader: Reader } = $props();

	/** The image the user right-clicked, and where, while its menu is open. */
	let menu = $state.raw<{ readonly image: PageImage; readonly x: number; readonly y: number }>();

	function onContextMenu(event: MouseEvent): void {
		const image = reader.imageAt(event.clientX, event.clientY);
		if (!image) return;
		event.preventDefault();
		menu = { image, x: event.clientX, y: event.clientY };
	}

	function onKeyDown(event: KeyboardEvent): void {
		const command = commandFor(event);
		if (!command) return;
		event.preventDefault();
		reader.run(command);
	}
</script>

<svelte:window oncontextmenu={onContextMenu} onkeydown={onKeyDown} />

<ReaderLayer {reader} />

{#if menu}
	{@const { image, x, y } = menu}
	<DropdownMenu.Root open onOpenChange={(open) => !open && (menu = undefined)}>
		<DropdownMenu.Content
			customAnchor={{ getBoundingClientRect: () => new DOMRect(x, y) }}
			aria-label="Yomi"
		>
			<DropdownMenu.Item
				disabled={image.status.kind === 'working' ||
					(image.status.kind === 'done' && !image.showOriginal)}
				onSelect={() => reader.showTranslation(image)}
			>
				<LanguagesIcon />
				Translate image
			</DropdownMenu.Item>
			<DropdownMenu.Item
				disabled={image.status.kind !== 'done' || image.showOriginal}
				onSelect={() => reader.showOriginal(image)}
			>
				<EyeOffIcon />
				Show original
			</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/if}
