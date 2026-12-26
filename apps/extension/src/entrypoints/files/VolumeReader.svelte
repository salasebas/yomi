<script lang="ts">
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
	import BookOpenIcon from '@lucide/svelte/icons/book-open';
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import GalleryVerticalIcon from '@lucide/svelte/icons/gallery-vertical';
	import RectangleVerticalIcon from '@lucide/svelte/icons/rectangle-vertical';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import XIcon from '@lucide/svelte/icons/x';
	import { drawingOf, Reader, ReaderLayer } from '@yomi/reader';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Kbd } from '@yomi/svelte-ui/components/kbd';
	import { Skeleton } from '@yomi/svelte-ui/components/skeleton';
	import { Toggle } from '@yomi/svelte-ui/components/toggle';
	import * as ToggleGroup from '@yomi/svelte-ui/components/toggle-group';
	import { untrack } from 'svelte';
	import { OffscreenConnection } from '@/lib/offscreen-connection';
	import { saveReadingPosition } from '@/lib/reading-positions';
	import {
		READING_DIRECTIONS,
		READING_LAYOUTS,
		volumeReaderSettings,
		type ReadingLayout
	} from '@/lib/settings';
	import type { SettingsState } from '@/lib/settings-state.svelte';
	import type { VolumeView } from './volume-view.svelte';

	let {
		view,
		settings,
		onclose
	}: {
		view: VolumeView;
		settings: SettingsState;
		onclose: () => void;
	} = $props();

	// A volume's address means nothing to the user, so a new term is not offered for it alone.
	const connection = new OffscreenConnection('');
	const reader = untrack(
		() =>
			new Reader(connection, volumeReaderSettings(settings.current), () => ({
				url: view.pageUrl,
				title: view.volume.name
			}))
	);

	const layout = $derived(settings.current.readingLayout);
	const direction = $derived(settings.current.readingDirection);
	const shown = $derived(view.shown(layout));
	const position = $derived(layout === 'strip' ? [view.current] : shown);
	const toTranslate = $derived(view.toTranslate(layout));
	const shapesKnown = $derived(view.shapesKnown);

	let scroller = $state<HTMLElement>();
	const slots = $state<HTMLElement[]>([]);
	const images = $state<(HTMLImageElement | null)[]>([]);

	const shownImages = $derived(shown.flatMap((index) => images[index] ?? []));
	const shownTranslations = $derived(
		reader.images.filter((image) => drawingOf(image.status) && shownImages.includes(image.element))
	);
	const showsOriginal = $derived(
		shownTranslations.length > 0 && shownTranslations.every((image) => image.showOriginal)
	);

	// The reader reads and writes its own state, so the effects track only what they pass it.
	$effect(() =>
		untrack(() => {
			const stop = reader.start();
			return () => {
				stop();
				connection.disconnect();
			};
		})
	);

	$effect(() => {
		const next = volumeReaderSettings(settings.current);
		untrack(() => reader.updateSettings(next));
	});

	$effect(() => {
		view.loadNearby(layout);
	});

	/** Pages load at their own pace, so the ones after a page still loading wait for it. */
	function readyInOrder(indexes: readonly number[]): HTMLImageElement[] {
		const ready: HTMLImageElement[] = [];
		for (const index of indexes) {
			if (view.pages[index]?.kind === 'failed') continue;
			const image = images[index];
			if (!image) break;
			ready.push(image);
		}
		return ready;
	}

	$effect(() => {
		const elements = readyInOrder(toTranslate);
		untrack(() => reader.translateAhead(elements));
	});

	$effect(() => {
		saveReadingPosition(view.volume.id, view.current).catch((error: unknown) =>
			console.error('Yomi could not save the reading position', { error })
		);
	});

	/** Where the strip was put at the page it opened on; undefined once the user scrolls. */
	let placedAt: number | undefined;

	function place(root: HTMLElement) {
		const slot = slots[view.current];
		if (placedAt === undefined || !slot) return;
		slot.scrollIntoView({ block: slot.offsetHeight < root.clientHeight ? 'center' : 'start' });
		placedAt = root.scrollTop;
	}

	function measure(root: HTMLElement) {
		const { top, bottom } = root.getBoundingClientRect();
		const middle = (top + bottom) / 2;
		const inViewport: number[] = [];
		let centered: number | undefined;
		for (const [index, slot] of slots.entries()) {
			const page = slot.getBoundingClientRect();
			// A page can overlap the edge of the screen by a fraction of a pixel.
			if (page.bottom > top + 1 && page.top < bottom - 1) inViewport.push(index);
			if (page.top <= middle && page.bottom > middle) centered = index;
		}
		view.setViewport(inViewport);
		if (placedAt !== undefined) return;
		// A short last page never reaches the middle of the screen.
		const atEnd = root.scrollTop > 0 && root.scrollTop + root.clientHeight >= root.scrollHeight - 1;
		view.current = atEnd ? view.count - 1 : (centered ?? view.current);
	}

	$effect(() => {
		if (layout !== 'strip' || !scroller) return;
		const root = scroller;
		// Until the user scrolls, the strip stays at the page it opened on while images change its size.
		placedAt = 0;
		root.style.overflowAnchor = 'none';
		const onscroll = () => {
			if (placedAt !== undefined) {
				const end = root.scrollHeight - root.clientHeight;
				if (Math.abs(root.scrollTop - Math.min(placedAt, end)) <= 1) return;
				placedAt = undefined;
				root.style.overflowAnchor = '';
			}
			measure(root);
		};
		const sizes = new ResizeObserver(() => {
			place(root);
			measure(root);
		});
		sizes.observe(root);
		for (const slot of slots) sizes.observe(slot);
		root.addEventListener('scroll', onscroll, { passive: true });
		return () => {
			sizes.disconnect();
			root.removeEventListener('scroll', onscroll);
			root.style.overflowAnchor = '';
			view.setViewport([]);
		};
	});

	// A page whose shape matches its placeholder does not resize, so its shape is awaited here too.
	$effect(() => {
		if (layout !== 'strip' || !scroller || shapesKnown === 0) return;
		const root = scroller;
		untrack(() => {
			place(root);
			measure(root);
		});
	});

	function rememberShape(index: number) {
		const image = images[index];
		if (image) view.setRatio(index, image.naturalWidth / image.naturalHeight);
	}

	/** Holds the page's place until its image is decoded, whose own shape then takes over. */
	function keepShape(ratio = 5 / 7) {
		return (node: HTMLElement) => {
			node.style.aspectRatio = `auto ${ratio}`;
		};
	}

	function setLayout(value: string) {
		const readingLayout = READING_LAYOUTS.find((candidate) => candidate === value);
		if (readingLayout) void settings.update({ readingLayout });
	}

	function setDirection(value: string) {
		const readingDirection = READING_DIRECTIONS.find((candidate) => candidate === value);
		if (readingDirection) void settings.update({ readingDirection });
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
		if (event.key === 'o' || event.key === 'O') {
			event.preventDefault();
			reader.toggleOriginal(...shownImages);
			return;
		}
		// The arrow keys move the focus inside a toggle group.
		if (event.target instanceof Element && event.target.closest('[role="group"]')) return;
		if (layout === 'strip') return;
		const forward = direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
		const backward = direction === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
		if (event.key !== forward && event.key !== backward) return;
		event.preventDefault();
		view.turn(layout, event.key === forward ? 1 : -1);
	}

	const CONTAINER: Record<ReadingLayout, string> = {
		strip: 'mx-auto flex max-w-3xl flex-col',
		single: 'flex h-full items-center justify-center',
		double: 'flex h-full items-center justify-center'
	};

	function slotClass(index: number): string {
		switch (layout) {
			case 'strip':
				return 'w-full';
			case 'single':
				return 'flex h-full w-full items-center justify-center';
			case 'double':
				if (shown.length === 1) return 'flex h-full w-full items-center justify-center';
				return `flex h-full min-w-0 flex-1 items-center ${index === shown[0] ? 'justify-end' : 'justify-start'}`;
			default: {
				const _exhaustive: never = layout;
				return _exhaustive;
			}
		}
	}
</script>

<svelte:window {onkeydown} />

{#snippet turnButton(step: number)}
	{@const label = step > 0 ? 'Next page' : 'Previous page'}
	{@const pointsLeft = step > 0 === (direction === 'rtl')}
	<Button
		variant="ghost"
		size="icon-sm"
		aria-label={label}
		title={label}
		disabled={step > 0 ? shown.at(-1) === view.count - 1 : shown[0] === 0}
		onclick={() => view.turn(layout, step)}
	>
		{#if pointsLeft}<ChevronLeftIcon />{:else}<ChevronRightIcon />{/if}
	</Button>
{/snippet}

<div class="flex h-dvh flex-col">
	<header class="flex flex-none flex-wrap items-center gap-2 border-b px-3 py-2">
		<Button
			variant="ghost"
			size="icon-sm"
			aria-label="Close volume"
			title="Close"
			onclick={onclose}
		>
			<XIcon />
		</Button>
		<h1 class="min-w-0 flex-1 basis-40 truncate text-sm font-medium" title={view.volume.name}>
			{view.volume.name}
		</h1>

		<div class="flex items-center gap-1" dir={layout === 'strip' ? 'ltr' : direction}>
			{#if layout !== 'strip'}
				{@render turnButton(-1)}
			{/if}
			<span class="px-1 text-sm text-muted-foreground tabular-nums" dir="ltr">
				{position.map((index) => index + 1).join('–')} of {view.count}
			</span>
			{#if layout !== 'strip'}
				{@render turnButton(1)}
			{/if}
		</div>

		<Button
			variant="ghost"
			size="icon-sm"
			class="sm:order-last"
			aria-label="Settings"
			title="Settings"
			onclick={() => browser.runtime.openOptionsPage()}
		>
			<SettingsIcon />
		</Button>

		<ToggleGroup.Root
			type="single"
			variant="outline"
			size="sm"
			value={layout}
			onValueChange={setLayout}
			aria-label="Layout"
		>
			<ToggleGroup.Item value="strip" aria-label="Long strip" title="Long strip">
				<GalleryVerticalIcon />
			</ToggleGroup.Item>
			<ToggleGroup.Item value="single" aria-label="Single page" title="Single page">
				<RectangleVerticalIcon />
			</ToggleGroup.Item>
			<ToggleGroup.Item value="double" aria-label="Double page" title="Double page">
				<BookOpenIcon />
			</ToggleGroup.Item>
		</ToggleGroup.Root>

		{#if layout !== 'strip'}
			<ToggleGroup.Root
				type="single"
				variant="outline"
				size="sm"
				value={direction}
				onValueChange={setDirection}
				aria-label="Reading direction"
			>
				<ToggleGroup.Item value="rtl" aria-label="Right to left" title="Right to left">
					<ArrowLeftIcon />
				</ToggleGroup.Item>
				<ToggleGroup.Item value="ltr" aria-label="Left to right" title="Left to right">
					<ArrowRightIcon />
				</ToggleGroup.Item>
			</ToggleGroup.Root>
		{/if}

		<Toggle
			variant="outline"
			size="sm"
			pressed={showsOriginal}
			onPressedChange={() => reader.toggleOriginal(...shownImages)}
			disabled={shownTranslations.length === 0}
			aria-keyshortcuts="O"
		>
			Original
			<Kbd class="pointer-coarse:hidden">O</Kbd>
		</Toggle>
	</header>

	<main
		bind:this={scroller}
		class={['min-h-0 flex-1', layout === 'strip' ? 'overflow-y-auto' : 'overflow-clip']}
	>
		<div class={CONTAINER[layout]} dir={layout === 'double' ? direction : undefined}>
			{#each view.pages as page, index (index)}
				<div
					bind:this={slots[index]}
					data-page={index}
					class={[slotClass(index), layout !== 'strip' && !shown.includes(index) && 'hidden']}
				>
					{#if page.kind === 'loaded'}
						<img
							bind:this={images[index]}
							src={page.url}
							alt={`Page ${index + 1}`}
							draggable="false"
							onload={() => rememberShape(index)}
							onerror={() => view.fail(index, 'the image is damaged')}
							class={layout === 'strip' ? 'block h-auto w-full' : 'max-h-full max-w-full'}
							{@attach keepShape(page.ratio)}
						/>
					{:else if page.kind === 'failed'}
						<div
							class={[
								'flex aspect-5/7 items-center justify-center p-4 text-center text-sm text-muted-foreground',
								layout === 'strip' ? 'w-full' : 'h-full max-w-full'
							]}
						>
							Page {index + 1} could not be read: {page.message}
						</div>
					{:else}
						<Skeleton
							class={['rounded-none', layout === 'strip' ? 'w-full' : 'h-full max-w-full']}
							{@attach keepShape(page.ratio)}
						/>
					{/if}
				</div>
			{/each}
		</div>
	</main>
</div>

<div class="absolute inset-s-0 inset-bs-0">
	<ReaderLayer {reader} />
</div>
