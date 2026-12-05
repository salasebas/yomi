<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Item from '@yomi/svelte-ui/components/item';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let { settings }: { settings: SettingsState } = $props();

	function remove(site: string): void {
		void settings.update({
			autoTranslateSites: settings.current.autoTranslateSites.filter((other) => other !== site)
		});
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>Sites translated as you scroll</Card.Title>
		<Card.Description>Turn a site on from Yomi's toolbar button while you read it.</Card.Description
		>
	</Card.Header>
	<Card.Content>
		{#if settings.current.autoTranslateSites.length === 0}
			<p class="text-sm text-muted-foreground">No sites yet.</p>
		{:else}
			<Item.Group>
				{#each settings.current.autoTranslateSites as site (site)}
					<Item.Root variant="outline" size="xs">
						<Item.Content>
							<Item.Title>{site}</Item.Title>
						</Item.Content>
						<Item.Actions>
							<Button
								variant="ghost"
								size="icon-sm"
								aria-label="Remove {site}"
								onclick={() => remove(site)}
							>
								<XIcon />
							</Button>
						</Item.Actions>
					</Item.Root>
				{/each}
			</Item.Group>
		{/if}
	</Card.Content>
</Card.Root>
