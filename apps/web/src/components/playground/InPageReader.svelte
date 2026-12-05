<script lang="ts">
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import * as Card from '@yomi/svelte-ui/components/card';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import { onMount } from 'svelte';

	const ENABLED_KEY = 'yomi-playground:in-page';

	let card = $state<HTMLElement | null>(null);
	let enabled = $state(false);

	onMount(() => {
		try {
			enabled = localStorage.getItem(ENABLED_KEY) === 'on';
		} catch {
			enabled = false;
		}
	});

	function setEnabled(value: boolean): void {
		enabled = value;
		try {
			if (value) localStorage.setItem(ENABLED_KEY, 'on');
			else localStorage.removeItem(ENABLED_KEY);
		} catch (error) {
			console.warn('The playground could not remember the in-page switch', error);
		}
	}

	function showSettings(): void {
		card?.scrollIntoView({ block: 'center' });
		card?.focus({ preventScroll: true });
	}
</script>

<Card.Root bind:ref={card} tabindex={-1} aria-labelledby="in-page-title">
	<Card.Header>
		<Card.Title id="in-page-title">Try Yomi without the extension</Card.Title>
		<Card.Description>
			Runs the same reader and models in this page. Hover over a page and press Translate.
		</Card.Description>
		<Card.Action>
			<Switch aria-labelledby="in-page-title" bind:checked={() => enabled, setEnabled} />
		</Card.Action>
	</Card.Header>
	{#if enabled}
		<Card.Content>
			{#await import('./InPageControls.svelte')}
				<p class="flex items-center gap-2 text-sm text-muted-foreground">
					<Spinner />
					Loading the reader
				</p>
			{:then { default: InPageControls }}
				<InPageControls onShowSettings={showSettings} />
			{:catch error}
				<Alert.Root variant="destructive">
					<CircleAlertIcon />
					<Alert.Title>Could not load the reader</Alert.Title>
					<Alert.Description
						>{error instanceof Error ? error.message : String(error)}</Alert.Description
					>
				</Alert.Root>
			{/await}
		</Card.Content>
	{/if}
</Card.Root>
