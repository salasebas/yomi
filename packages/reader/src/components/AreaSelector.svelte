<script lang="ts">
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Kbd } from '@yomi/svelte-ui/components/kbd';
	import { boxBetween, MIN_AREA_SIDE, type ViewportRect } from '../area';

	let { onSelect, onCancel }: { onSelect: (rect: ViewportRect) => void; onCancel: () => void } =
		$props();

	let start = $state<{ x: number; y: number; pointerId: number }>();
	let rect = $state<ViewportRect>();

	function onpointerdown(event: PointerEvent): void {
		if (!event.isTrusted || start || event.button !== 0) return;
		event.preventDefault();
		if (event.currentTarget instanceof Element)
			event.currentTarget.setPointerCapture(event.pointerId);
		start = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
		rect = undefined;
	}

	function onpointermove(event: PointerEvent): void {
		if (!event.isTrusted || start?.pointerId !== event.pointerId) return;
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		rect = boxBetween(start, { x: event.clientX, y: event.clientY }, viewport);
	}

	function finishDrag(event: PointerEvent): void {
		if (!event.isTrusted || start?.pointerId !== event.pointerId) return;
		const selected = event.type === 'pointerup' ? rect : undefined;
		start = undefined;
		rect = undefined;
		if (selected && selected.width >= MIN_AREA_SIDE && selected.height >= MIN_AREA_SIDE) {
			onSelect(selected);
		}
	}

	function onkeydown(event: KeyboardEvent): void {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		event.stopPropagation();
		onCancel();
	}

	function place(box: ViewportRect) {
		return (node: HTMLElement) => {
			node.style.translate = `${box.x}px ${box.y}px`;
			node.style.width = `${box.width}px`;
			node.style.height = `${box.height}px`;
		};
	}
</script>

<svelte:window onkeydowncapture={onkeydown} />

<div
	popover="manual"
	class="pointer-events-auto fixed inset-0 m-0 size-full max-h-none max-w-none border-0 bg-transparent p-0 text-foreground"
	{@attach (node) => node.showPopover()}
>
	<div
		class="absolute inset-0 cursor-crosshair touch-none bg-background/30 select-none"
		role="application"
		aria-label="Area to translate"
		{onpointerdown}
		{onpointermove}
		onpointerup={finishDrag}
		onpointercancel={finishDrag}
	>
		{#if rect}
			<div
				class="absolute inset-s-0 inset-bs-0 rounded-sm border-2 border-primary bg-primary/10"
				{@attach place(rect)}
			></div>
		{/if}
	</div>

	<div
		class="absolute inset-x-0 inset-bs-4 mx-auto flex w-fit items-center gap-3 rounded-4xl border bg-popover py-1.5 ps-4 pe-1.5 text-sm text-popover-foreground shadow-md"
		role="status"
	>
		<span>Drag over the area to translate</span>
		<Kbd>Esc</Kbd>
		<Button size="sm" variant="ghost" onclick={onCancel}>Cancel</Button>
	</div>
</div>
