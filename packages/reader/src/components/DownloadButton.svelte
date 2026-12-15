<script lang="ts">
	import DownloadIcon from '@lucide/svelte/icons/download';
	import PlayIcon from '@lucide/svelte/icons/play';
	import SquareIcon from '@lucide/svelte/icons/square';
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '@yomi/svelte-ui/components/button';

	let {
		action,
		name,
		onclick
	}: {
		action: 'download' | 'resume' | 'stop' | 'cancel';
		name: string;
		onclick: () => void;
	} = $props();

	const label = $derived(
		{
			download: `Download ${name}`,
			resume: `Resume ${name} download`,
			stop: `Stop ${name} download`,
			cancel: `Cancel ${name} request`
		}[action]
	);
</script>

<Button variant="outline" size="icon" aria-label={label} title={label} {onclick}>
	{#if action === 'download'}
		<DownloadIcon />
	{:else if action === 'resume'}
		<PlayIcon />
	{:else if action === 'stop'}
		<SquareIcon />
	{:else}
		<XIcon />
	{/if}
</Button>
