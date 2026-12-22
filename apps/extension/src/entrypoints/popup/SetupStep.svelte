<script lang="ts" module>
	/** Where the chosen translator is on its way to being usable. */
	export type Setup =
		| { readonly kind: 'ready' }
		| { readonly kind: 'unavailable'; readonly note: string }
		| {
				readonly kind: 'needed';
				readonly label: string;
				readonly note: string;
				readonly start: () => void;
		  }
		| {
				readonly kind: 'running';
				readonly name: string;
				/** `undefined` while the total is unknown or the files are being set up. */
				readonly percent: number | undefined;
				readonly cancel: () => void;
		  };
</script>

<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Field from '@yomi/svelte-ui/components/field';
	import { Progress } from '@yomi/svelte-ui/components/progress';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import type { Snippet } from 'svelte';

	let {
		setup,
		error,
		children
	}: {
		setup: Setup;
		error?: string;
		/** What takes the place of the step once the translator is ready. */
		children: Snippet;
	} = $props();
</script>

{#if setup.kind === 'ready'}
	{@render children()}
{:else if setup.kind === 'unavailable'}
	<Field.Description>{setup.note}</Field.Description>
{:else if setup.kind === 'needed'}
	<Button size="lg" class="w-full" onclick={setup.start}>{setup.label}</Button>
	<Field.Description>{setup.note}</Field.Description>
{:else}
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
