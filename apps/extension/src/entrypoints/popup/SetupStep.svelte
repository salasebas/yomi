<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Field from '@yomi/svelte-ui/components/field';
	import { Progress } from '@yomi/svelte-ui/components/progress';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import type { Snippet } from 'svelte';
	import type { Setup } from '@/lib/translator-setups.svelte';

	let {
		setup,
		error,
		openSettings,
		children
	}: {
		setup: Setup;
		error: string | undefined;
		openSettings: () => void;
		/** What takes the place of the step once the translator is ready. */
		children: Snippet;
	} = $props();

	const step = $derived.by(() => {
		if (setup.kind === 'needed') return setup;
		if (setup.kind === 'incomplete') {
			return {
				label: `Add your ${setup.missing}`,
				note: 'Opens Settings. Yomi needs it to translate.',
				start: openSettings
			};
		}
		return undefined;
	});
</script>

{#if setup.kind === 'ready' || setup.kind === 'checking'}
	{@render children()}
{:else if setup.kind === 'unavailable'}
	<Field.Description>{setup.note} Pick another translator above.</Field.Description>
{:else if step}
	<Button size="lg" class="w-full" onclick={step.start}>{step.label}</Button>
	<Field.Description>{step.note}</Field.Description>
{:else if setup.kind === 'running'}
	<div class="flex h-10 items-center gap-3">
		{#if setup.percent === undefined}
			<Spinner aria-label={`Preparing ${setup.name}`} />
			<span class="flex-1 text-sm">Setting up…</span>
		{:else}
			<Progress
				class="flex-1"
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
{/if}
{#if error}
	<Field.Error>{error}</Field.Error>
{/if}
