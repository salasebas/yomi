<script lang="ts">
	import { ReaderLayer, type Reader } from '@yomi/reader';
	import { commandFor } from '../../playground/shortcuts';

	let { reader }: { reader: Reader } = $props();

	function onKeyDown(event: KeyboardEvent): void {
		const command = commandFor(event);
		if (!command) return;
		event.preventDefault();
		reader.run(command);
	}
</script>

<svelte:window onkeydown={onKeyDown} />

<ReaderLayer {reader} />
