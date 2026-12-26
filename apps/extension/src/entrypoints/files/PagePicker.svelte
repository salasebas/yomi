<script lang="ts">
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import * as Attachment from '@yomi/svelte-ui/components/attachment';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Input } from '@yomi/svelte-ui/components/input';
	import * as Popover from '@yomi/svelte-ui/components/popover';
	import { Skeleton } from '@yomi/svelte-ui/components/skeleton';
	import type { VolumeView } from './volume-view.svelte';

	let {
		view,
		position,
		onpick
	}: {
		view: VolumeView;
		/** The pages being read. */
		position: readonly number[];
		onpick: (index: number) => void;
	} = $props();

	let open = $state(false);
	let grid = $state<HTMLElement>();
	let typed = $state<number>();

	const label = $derived(position.map((index) => index + 1).join('–'));

	function pick(index: number) {
		open = false;
		onpick(index);
	}

	function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		if (typed !== undefined) pick(typed - 1);
	}

	/** Scrolls the grid alone: `scrollIntoView` would also scroll the pages behind it. */
	function showCurrent(event: Event) {
		event.preventDefault();
		typed = undefined;
		const current = grid?.querySelector<HTMLElement>('[aria-current]');
		if (!grid || !current) return;
		const box = current.getBoundingClientRect();
		grid.scrollTop +=
			box.top - grid.getBoundingClientRect().top - (grid.clientHeight - box.height) / 2;
		current.focus({ preventScroll: true });
	}

	function drawWhenShown(index: number) {
		return (node: HTMLElement) => {
			let drop: (() => void) | undefined;
			const observer = new IntersectionObserver(
				(entries) => {
					drop?.();
					drop = entries.at(-1)?.isIntersecting ? view.thumbnails.want(index) : undefined;
				},
				{ root: grid, rootMargin: '50% 0px' }
			);
			observer.observe(node);
			return () => {
				observer.disconnect();
				drop?.();
			};
		};
	}
</script>

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="sm" dir="ltr" title="Go to a page">
				<span class="tabular-nums">{label} of {view.count}</span>
				<ChevronDownIcon class="text-muted-foreground" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		dir="ltr"
		class="max-h-(--bits-popover-content-available-height) w-96 max-w-(--bits-popover-content-available-width)"
		aria-label="Pages"
		collisionPadding={12}
		onOpenAutoFocus={showCurrent}
	>
		<form class="flex items-center gap-2" {onsubmit}>
			<Input
				type="number"
				bind:value={typed}
				min={1}
				max={view.count}
				required
				aria-label="Page number"
				placeholder={`Page 1 to ${view.count}`}
			/>
			<Button type="submit" variant="secondary">Go</Button>
		</form>
		<div
			bind:this={grid}
			class="relative -mx-1 grid max-h-96 min-h-0 grid-cols-4 gap-2 overflow-y-auto overscroll-contain p-1"
		>
			{#each view.pages as _, index (index)}
				{@const current = position.includes(index)}
				<div class={['rounded-3xl', current && 'ring-2 ring-primary']}>
					<Attachment.Root orientation="vertical" class="w-full">
						<Attachment.Media class="aspect-5/7" {@attach drawWhenShown(index)}>
							{#if view.thumbnails.urls[index]}
								<img
									src={view.thumbnails.urls[index]}
									alt=""
									draggable="false"
									class="size-full object-cover"
								/>
							{:else}
								<Skeleton class="size-full rounded-none" />
							{/if}
						</Attachment.Media>
						<span
							class={[
								'text-center tabular-nums',
								current ? 'font-medium' : 'text-muted-foreground'
							]}
						>
							{index + 1}
						</span>
						<Attachment.Trigger
							aria-label={`Go to page ${index + 1}`}
							aria-current={current ? 'page' : undefined}
							onclick={() => pick(index)}
						/>
					</Attachment.Root>
				</div>
			{/each}
		</div>
	</Popover.Content>
</Popover.Root>
