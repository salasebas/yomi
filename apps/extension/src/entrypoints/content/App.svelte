<script lang="ts">
	import { ReaderLayer, type Reader } from '@yomi/reader';
	import { MediaQuery } from 'svelte/reactivity';

	let { reader }: { reader: Reader } = $props();

	const dark = new MediaQuery('prefers-color-scheme: dark');
</script>

<div class={['font-sans text-foreground antialiased', dark.current && 'dark']}>
	<ReaderLayer {reader} />
</div>
