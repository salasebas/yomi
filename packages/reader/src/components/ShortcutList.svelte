<script lang="ts">
	import { Kbd } from '@yomi/svelte-ui/components/kbd';
	import { PEEK_KEY } from '../commands';

	let {
		shortcuts
	}: {
		/** `keys` is undefined when the user removed the shortcut. */
		shortcuts: readonly { readonly description: string; readonly keys: string | undefined }[];
	} = $props();
</script>

<ul class="flex flex-col gap-2 text-sm">
	{#each shortcuts as shortcut (shortcut.description)}
		<li class="flex items-center justify-between gap-4">
			<span>{shortcut.description}</span>
			{#if shortcut.keys}
				<Kbd>{shortcut.keys}</Kbd>
			{:else}
				<span class="text-muted-foreground">Not set</span>
			{/if}
		</li>
	{/each}
	<li class="flex items-center justify-between gap-4">
		<span>Hold to peek at the original under the pointer</span>
		<Kbd>{PEEK_KEY}</Kbd>
	</li>
</ul>
