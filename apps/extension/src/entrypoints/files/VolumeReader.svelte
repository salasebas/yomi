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
	import { READING_LAYOUTS, volumeReaderSettings, type ReadingLayout } from '@/lib/settings';
	import type { SettingsState } from '@/lib/settings-state.svelte';
	import PagePicker from './PagePicker.svelte';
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

	$effect(() => {
		if (layout !== 'double') return;
		void direction;
		const spread = shownImages;
		untrack(() => {
			for (const image of reader.images) {
				if (spread.includes(image.element)) image.measure();
			}
		});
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
		for (const { element, status } of reader.images) {
			const index = images.indexOf(element);
			if (status.kind !== 'done' || index < 0) continue;
			const { page, targetLanguage, bubblesOnly, encodedPatches } = status;
			view.translations.set(index, { page, targetLanguage, bubblesOnly, encodedPatches });
		}
	});

	// One effect, so a page with a finished translation is restored before it could be queued.
	$effect(() => {
		const { targetLanguage, bubblesOnly } = settings.current;
		const finished = images.flatMap((image, index) => {
			const translation = view.translations.get(index);
			return image &&
				translation?.targetLanguage === targetLanguage &&
				translation.bubblesOnly === bubblesOnly
				? [{ image, translation }]
				: [];
		});
		const elements = readyInOrder(toTranslate);
		untrack(() => {
			for (const { image, translation } of finished) void reader.restore(image, translation);
			reader.translateAhead(elements);
		});
	});

	$effect(() => {
		saveReadingPosition(view.volume.id, view.current).catch((error: unknown) =>
			console.error('Yomi could not save the reading position', { error })
		);
	});

	// The strip scrolls the document, like a site: the browser then moves the pages and the
	// translations over them together, even while a model keeps this thread busy.
	const strip = document.documentElement;
	let header = $state<HTMLElement>();
	/** Where the strip was put at the page it opened on; undefined once the user scrolls. */
	let placedAt: number | undefined;

	/** Until the user scrolls, the strip stays at the current page while images change its size. */
	function holdPlace() {
		placedAt = strip.scrollTop;
		strip.style.overflowAnchor = 'none';
	}

	function releasePlace() {
		placedAt = undefined;
		strip.style.overflowAnchor = '';
	}

	/** An image can load between a scroll and its event, so this compares positions instead. */
	function releaseIfScrolled() {
		if (placedAt === undefined) return;
		const end = strip.scrollHeight - strip.clientHeight;
		if (Math.abs(strip.scrollTop - Math.min(placedAt, end)) > 1) releasePlace();
	}

	function place(bar: HTMLElement) {
		releaseIfScrolled();
		const slot = slots[view.current];
		if (placedAt === undefined || !slot) return;
		const { top, height } = slot.getBoundingClientRect();
		const room = innerHeight - bar.offsetHeight;
		strip.scrollTop += top - bar.offsetHeight - Math.max(0, (room - height) / 2);
		placedAt = strip.scrollTop;
	}

	function measure(bar: HTMLElement) {
		const top = bar.offsetHeight;
		const bottom = innerHeight;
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
		const atEnd =
			strip.scrollTop > 0 && strip.scrollTop + strip.clientHeight >= strip.scrollHeight - 1;
		view.current = atEnd ? view.count - 1 : (centered ?? view.current);
	}

	$effect(() => {
		if (layout !== 'strip' || !header) return;
		const bar = header;
		holdPlace();
		const onscroll = () => {
			releaseIfScrolled();
			if (placedAt === undefined) measure(bar);
		};
		const update = () => {
			place(bar);
			measure(bar);
		};
		const sizes = new ResizeObserver(update);
		sizes.observe(bar);
		for (const slot of slots) sizes.observe(slot);
		window.addEventListener('scroll', onscroll, { passive: true });
		window.addEventListener('resize', update);
		return () => {
			sizes.disconnect();
			window.removeEventListener('scroll', onscroll);
			window.removeEventListener('resize', update);
			releasePlace();
			view.setViewport([]);
		};
	});

	// A page whose shape matches its placeholder does not resize, so its shape is awaited here too.
	$effect(() => {
		if (layout !== 'strip' || !header || shapesKnown === 0) return;
		const bar = header;
		untrack(() => {
			place(bar);
			measure(bar);
		});
	});

	function goTo(index: number) {
		view.goTo(layout, index);
		if (layout !== 'strip' || !header) return;
		holdPlace();
		place(header);
		measure(header);
	}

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

	/** A click leaves the focus where it was, so the arrow keys keep turning pages after it. */
	function keepFocus(event: MouseEvent) {
		event.preventDefault();
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
		if (event.target instanceof Element && event.target.closest('[data-slot="popover-content"]'))
			return;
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

<div class={['flex flex-col', layout === 'strip' ? 'min-h-dvh' : 'h-dvh']}>
	<header
		bind:this={header}
		class="sticky inset-bs-0 z-20 flex flex-none flex-wrap items-center gap-2 border-b bg-background px-3 py-2"
	>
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
			<PagePicker {view} {position} onpick={goTo} />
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
			onmousedown={keepFocus}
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
			<Button
				variant="outline"
				size="sm"
				title="Change the reading direction"
				onclick={() =>
					void settings.update({ readingDirection: direction === 'rtl' ? 'ltr' : 'rtl' })}
			>
				{#if direction === 'rtl'}<ArrowLeftIcon />{:else}<ArrowRightIcon />{/if}
				{direction === 'rtl' ? 'Right to left' : 'Left to right'}
			</Button>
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

	<main class={['min-h-0 flex-1', layout !== 'strip' && 'overflow-clip']}>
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
							decoding="sync"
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
