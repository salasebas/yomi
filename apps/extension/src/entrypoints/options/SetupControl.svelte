<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Progress } from '@yomi/svelte-ui/components/progress';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import type { Setup } from '@/lib/translator-setups.svelte';

	let { setup }: { setup: Setup } = $props();
</script>

{#if setup.kind === 'needed'}
	<Button variant="outline" size="sm" aria-label={setup.label} onclick={setup.start}
		>{setup.action}</Button
	>
{:else if setup.kind === 'running'}
	<div class="flex items-center gap-2">
		{#if setup.percent === undefined}
			<Spinner aria-label={`Preparing ${setup.name}`} />
			<span class="text-sm">Setting up…</span>
		{:else}
			<Progress
				class="w-20"
				value={setup.percent}
				max={100}
				aria-label={`${setup.name} download progress`}
			/>
			<span class="min-w-9 text-end text-sm tabular-nums">{setup.percent}%</span>
		{/if}
		<Button
			variant="ghost"
			size="icon-sm"
			aria-label={`Stop ${setup.name} download`}
			onclick={setup.cancel}
		>
			<XIcon />
		</Button>
	</div>
{:else if setup.kind !== 'checking'}
	<span class="text-sm text-muted-foreground">
		{#if setup.kind === 'ready'}
			Ready
		{:else if setup.kind === 'incomplete'}
			Needs {setup.missing === 'API key' ? 'a key' : `a ${setup.missing}`}
		{:else}
			Unavailable
		{/if}
	</span>
{/if}
