<script lang="ts">
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import * as Card from '@yomi/svelte-ui/components/card';
	import { Skeleton } from '@yomi/svelte-ui/components/skeleton';

	let card = $state<HTMLElement | null>(null);

	function showSettings(): void {
		card?.scrollIntoView({ block: 'center' });
		card?.focus({ preventScroll: true });
	}
</script>

<Card.Root bind:ref={card} tabindex={-1} aria-labelledby="in-page-title">
	<Card.Header>
		<Card.Title id="in-page-title">Try Yomi without the extension</Card.Title>
		<Card.Description>
			Translate the pages below right here, without installing anything.
		</Card.Description>
	</Card.Header>
	<Card.Content>
		{#await import('./InPageControls.svelte')}
			<div class="flex flex-col gap-7" role="status">
				<span class="sr-only">Loading Yomi</span>
				<div class="grid grid-steps items-start gap-6" aria-hidden="true">
					<div class="flex flex-col gap-3">
						<Skeleton class="h-4 w-24" />
						<Skeleton class="h-9 rounded-4xl" />
					</div>
					<div class="flex flex-col gap-3">
						<Skeleton class="h-4 w-20" />
						<Skeleton class="h-9 rounded-4xl" />
						<Skeleton class="h-4 w-3/4" />
					</div>
				</div>
				<div class="flex flex-col gap-2.5" aria-hidden="true">
					{#each ['ja', 'ko', 'zh'] as language (language)}
						<Skeleton class="h-16" />
					{/each}
				</div>
				<div class="flex items-center justify-between gap-6 border-bs pbs-7" aria-hidden="true">
					<div class="flex flex-1 flex-col gap-2">
						<Skeleton class="h-4 w-32" />
						<Skeleton class="h-4 w-64 max-w-full" />
					</div>
					<Skeleton class="h-5 w-9 rounded-full" />
				</div>
			</div>
		{:then { default: InPageControls }}
			<InPageControls onShowSettings={showSettings} />
		{:catch error}
			<Alert.Root variant="destructive">
				<CircleAlertIcon />
				<Alert.Title>Could not load Yomi</Alert.Title>
				<Alert.Description
					>{error instanceof Error ? error.message : String(error)}</Alert.Description
				>
			</Alert.Root>
		{/await}
	</Card.Content>
</Card.Root>
