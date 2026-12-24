<script lang="ts">
	import * as Card from '@yomi/svelte-ui/components/card';
	import type { HTMLAttributes } from 'svelte/elements';

	let { children, ...props }: Omit<HTMLAttributes<HTMLDivElement>, 'class'> = $props();
</script>

<Card.Root size="sm">
	<Card.Content>
		<div {...props} class="divide-y *:py-3.5 *:first:pt-0 *:last:pb-0">
			{@render children?.()}
		</div>
	</Card.Content>
</Card.Root>
