<script lang="ts">
	import type { Box } from '@yomi/engine';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { Textarea } from '@yomi/svelte-ui/components/textarea';
	import { onMount, untrack } from 'svelte';
	import { on } from 'svelte/events';
	import { moveBox, resizeAround, rotationTowards, spanBox, type Point } from '../edit-geometry';
	import type { PageImage } from '../page-image.svelte';
	import type { Reader } from '../reader.svelte';
	import type { Bubble, TranslatedImage } from '../translated-image.svelte';

	/** Display pixels a press must travel before it drags the bubble instead of selecting it. */
	const DRAG_THRESHOLD = 3;
	/** The smallest area, in display pixels, that a drawn box reads. */
	const MIN_DRAWN_SIDE = 8;

	let {
		image,
		translation,
		reader,
		selectedId = $bindable(),
		textBubbleId = $bindable(),
		drawing = $bindable()
	}: {
		image: PageImage;
		translation: TranslatedImage;
		reader: Reader;
		selectedId: number | undefined;
		/** The bubble whose translation is open for typing over the page. */
		textBubbleId: number | undefined;
		/** Whether a press draws a box to read, instead of selecting a bubble. */
		drawing: boolean;
	} = $props();

	let layer = $state<HTMLDivElement>();
	let draft = $state<Box>();
	let typed = $state('');
	let opened = '';
	let cancelTyping = false;

	$effect.pre(() => {
		const bubbleId = textBubbleId;
		untrack(() => {
			opened = translation.find(bubbleId)?.region.translation ?? '';
			typed = opened;
			cancelTyping = false;
		});
	});

	const scaleX = $derived(image.placement.content.width / translation.page.width);
	const scaleY = $derived(image.placement.content.height / translation.page.height);

	function place(box: Box, rotation = 0) {
		return (node: HTMLElement) => {
			node.style.translate = `${box.x1 * scaleX}px ${box.y1 * scaleY}px`;
			node.style.width = `${(box.x2 - box.x1) * scaleX}px`;
			node.style.height = `${(box.y2 - box.y1) * scaleY}px`;
			node.style.rotate = `${rotation}deg`;
		};
	}

	function toImage(event: PointerEvent): Point {
		const rect = layer?.getBoundingClientRect();
		return {
			x: (event.clientX - (rect?.left ?? 0)) / scaleX,
			y: (event.clientY - (rect?.top ?? 0)) / scaleY
		};
	}

	/**
	 * Follows a press until release; `onMove` gets the pointer and where the press began, in image
	 * pixels. `onEnd` gets `undefined` when the browser cancels the press, such as to scroll.
	 */
	function drag(
		event: PointerEvent,
		onMove: (point: Point, start: Point) => void,
		onEnd?: (point: Point | undefined, start: Point) => void
	): void {
		if (event.button !== 0 || !(event.currentTarget instanceof HTMLElement)) return;
		event.stopPropagation();
		const target = event.currentTarget;
		target.setPointerCapture(event.pointerId);
		const start = toImage(event);
		const move = (next: PointerEvent) => onMove(toImage(next), start);
		const end = (last: PointerEvent) => {
			target.removeEventListener('pointermove', move);
			target.removeEventListener('pointerup', end);
			target.removeEventListener('pointercancel', end);
			onEnd?.(last.type === 'pointerup' ? toImage(last) : undefined, start);
		};
		target.addEventListener('pointermove', move);
		target.addEventListener('pointerup', end);
		target.addEventListener('pointercancel', end);
	}

	function startMove(event: PointerEvent, bubble: Bubble): void {
		selectedId = bubble.id;
		const area = bubble.lettering.area;
		let moving = false;
		drag(event, (point, start) => {
			const dx = point.x - start.x;
			const dy = point.y - start.y;
			moving ||= Math.hypot(dx * scaleX, dy * scaleY) >= DRAG_THRESHOLD;
			if (moving) translation.restyle(bubble, { area: moveBox(area, dx, dy) });
		});
	}

	function startResize(event: PointerEvent, bubble: Bubble): void {
		const { area, rotation } = bubble.lettering;
		drag(event, (point) =>
			translation.restyle(bubble, { area: resizeAround(area, rotation, point) })
		);
	}

	function startRotate(event: PointerEvent, bubble: Bubble): void {
		const area = bubble.lettering.area;
		drag(event, (point) => translation.restyle(bubble, { rotation: rotationTowards(area, point) }));
	}

	function startDrawing(event: PointerEvent): void {
		if (!event.isTrusted) return;
		drag(
			event,
			(point, start) => (draft = spanBox(start, point)),
			(point, start) => {
				draft = undefined;
				if (!point) return;
				drawing = false;
				const box = spanBox(start, point);
				const wide = (box.x2 - box.x1) * scaleX >= MIN_DRAWN_SIDE;
				const tall = (box.y2 - box.y1) * scaleY >= MIN_DRAWN_SIDE;
				if (wide && tall) void reader.readArea(image, translation, box);
			}
		);
	}

	function onBubbleKey(event: KeyboardEvent, bubble: Bubble): void {
		if (event.target !== event.currentTarget) return;
		const step = event.shiftKey ? 10 : 1;
		const nudge: Record<string, [number, number]> = {
			ArrowLeft: [-step / scaleX, 0],
			ArrowRight: [step / scaleX, 0],
			ArrowUp: [0, -step / scaleY],
			ArrowDown: [0, step / scaleY]
		};
		const offset = nudge[event.key];
		if (offset) {
			event.preventDefault();
			translation.restyle(bubble, { area: moveBox(bubble.lettering.area, ...offset) });
		} else if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			if (selectedId === bubble.id) openText(bubble);
			else selectedId = bubble.id;
		} else if (event.key === 'Delete' || event.key === 'Backspace') {
			event.preventDefault();
			selectedId = undefined;
			focus();
			translation.remove(bubble);
		} else if (event.key === 'Escape') {
			selectedId = undefined;
		}
	}

	/**
	 * Keeps the keyboard in the editor when the focused element goes away, so the next key does not
	 * reach the page.
	 */
	export function focus(): void {
		layer?.focus({ preventScroll: true });
	}

	onMount(focus);

	function openText(bubble: Bubble): void {
		selectedId = bubble.id;
		textBubbleId = bubble.id;
	}

	function closeText(bubble: Bubble): void {
		if (!cancelTyping && typed !== opened) translation.update(bubble, { translation: typed });
		textBubbleId = undefined;
	}

	/** A field that still has the focus when the page closes gets no `blur`. The reader saves on the same event, after this. */
	$effect(() =>
		on(
			window,
			'pagehide',
			() => {
				const bubble = translation.find(textBubbleId);
				if (bubble) closeText(bubble);
			},
			{ capture: true }
		)
	);

	function onTextKey(event: KeyboardEvent): void {
		if (!(event.currentTarget instanceof HTMLTextAreaElement)) return;
		if (event.key === 'Escape') {
			cancelTyping = true;
			event.currentTarget.parentElement?.focus({ preventScroll: true });
		} else if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			event.currentTarget.parentElement?.focus({ preventScroll: true });
		}
	}
</script>

<div
	bind:this={layer}
	class="pointer-events-auto absolute inset-0 touch-none outline-none select-none"
	tabindex="-1"
	data-yomi-edit-layer
	role="presentation"
	onpointerdown={() => (selectedId = undefined)}
>
	{#each translation.bubbles as bubble, index (bubble.id)}
		{@const selected = selectedId === bubble.id}
		{@const lettering = bubble.lettering}
		<div
			class={[
				'absolute inset-s-0 inset-bs-0 cursor-move rounded-md border outline-ring focus-visible:outline-2',
				selected
					? 'border-primary ring-3 ring-ring/30'
					: 'border-dashed border-primary/60 hover:bg-primary/10',
				textBubbleId === bubble.id && 'bg-background'
			]}
			role="button"
			tabindex="0"
			aria-label={`Bubble ${index + 1}: ${bubble.region.translation}`}
			aria-pressed={selected}
			data-yomi-bubble={bubble.id}
			{@attach place(lettering.area, lettering.rotation)}
			onpointerdown={(event) => startMove(event, bubble)}
			ondblclick={(event) => {
				if (event.target === event.currentTarget) openText(bubble);
			}}
			onkeydown={(event) => onBubbleKey(event, bubble)}
		>
			{#if textBubbleId === bubble.id}
				<Textarea
					class="min-h-full"
					aria-label="Translation"
					bind:value={typed}
					onpointerdown={(event: PointerEvent) => event.stopPropagation()}
					onkeydown={onTextKey}
					onblur={() => closeText(bubble)}
					{@attach (node: HTMLElement) => node.focus()}
				/>
			{:else if selected}
				<div
					class="absolute inset-e-0 inset-be-0 size-4 translate-x-1/2 translate-y-1/2 cursor-nwse-resize rounded-full border-2 border-primary bg-background"
					aria-hidden="true"
					data-yomi-resize
					onpointerdown={(event) => startResize(event, bubble)}
				></div>
				<div
					class="absolute inset-s-1/2 inset-bs-0 size-4 -translate-x-1/2 -translate-y-7 cursor-grab rounded-full border-2 border-primary bg-background"
					aria-hidden="true"
					data-yomi-rotate
					onpointerdown={(event) => startRotate(event, bubble)}
				></div>
			{/if}
		</div>
	{/each}

	{#if translation.pending?.kind === 'read-area'}
		<div
			class="absolute inset-s-0 inset-bs-0 flex items-center justify-center rounded-md border-2 border-dashed border-primary bg-background/60"
			role="status"
			aria-label="Reading the area"
			{@attach place(translation.pending.box)}
		>
			<Spinner />
		</div>
	{/if}

	{#if drawing && !translation.pending}
		<div
			class="absolute inset-0 cursor-crosshair"
			role="presentation"
			data-yomi-draw
			onpointerdown={startDrawing}
		>
			{#if draft}
				<div
					class="absolute inset-s-0 inset-bs-0 rounded-md border-2 border-dashed border-primary bg-primary/10"
					{@attach place(draft)}
				></div>
			{/if}
		</div>
	{/if}
</div>
