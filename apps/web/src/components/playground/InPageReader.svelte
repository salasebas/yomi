<script lang="ts">
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import * as Card from '@yomi/svelte-ui/components/card';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';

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
			<p class="flex items-center gap-2 text-sm text-muted-foreground">
				<Spinner />
				Loading Yomi
			</p>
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
