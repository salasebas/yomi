<script lang="ts">
	import HammerIcon from '@lucide/svelte/icons/hammer';
	import PuzzleIcon from '@lucide/svelte/icons/puzzle';
	import TextSearchIcon from '@lucide/svelte/icons/text-search';
	import * as Item from '@yomi/svelte-ui/components/item';
</script>

<ol class="grid grid-steps gap-3">
	<li>
		<Item.Root variant="outline" class="h-full">
			<Item.Media variant="icon"><HammerIcon /></Item.Media>
			<Item.Content>
				<Item.Title>Build the extension</Item.Title>
				<Item.Description><code>bun run --filter @yomi/extension build</code></Item.Description>
			</Item.Content>
		</Item.Root>
	</li>
	<li>
		<Item.Root variant="outline" class="h-full">
			<Item.Media variant="icon"><PuzzleIcon /></Item.Media>
			<Item.Content>
				<Item.Title>Load it unpacked</Item.Title>
				<Item.Description class="line-clamp-none">
					In <code>chrome://extensions</code>, turn on Developer mode, choose Load unpacked and pick
					<code>apps/extension/.output/chrome-mv3</code>.
				</Item.Description>
			</Item.Content>
		</Item.Root>
	</li>
	<li>
		<Item.Root variant="outline" class="h-full">
			<Item.Media variant="icon"><TextSearchIcon /></Item.Media>
			<Item.Content>
				<Item.Title>Compare with the reference</Item.Title>
				<Item.Description>
					Open the reference text under a page to check what Yomi reads.
				</Item.Description>
			</Item.Content>
		</Item.Root>
	</li>
</ol>
