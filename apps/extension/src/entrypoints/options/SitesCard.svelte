<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { LANGUAGE_NAMES } from '@yomi/engine';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { isAutoTranslated, siteLanguage } from '@/lib/settings';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let { settings }: { settings: SettingsState } = $props();

	const sites = $derived([
		...new Set([
			...settings.current.autoTranslateSites,
			...Object.keys(settings.current.siteLanguages)
		])
	]);

	function describe(site: string): string {
		const language = LANGUAGE_NAMES[siteLanguage(settings.current, site)];
		return isAutoTranslated(settings.current, site)
			? `${language}, translated as you scroll`
			: language;
	}

	function remove(site: string): void {
		const { [site]: _, ...siteLanguages } = settings.current.siteLanguages;
		void settings.update({
			autoTranslateSites: settings.current.autoTranslateSites.filter((other) => other !== site),
			siteLanguages
		});
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>Sites</Card.Title>
		<Card.Description
			>Set a site's language and turn on translating as you scroll from Yomi's toolbar button while
			you read it.</Card.Description
		>
	</Card.Header>
	<Card.Content>
		{#if sites.length === 0}
			<p class="text-sm text-muted-foreground">No sites yet.</p>
		{:else}
			<Item.Group>
				{#each sites as site (site)}
					<Item.Root variant="outline" size="xs">
						<Item.Content>
							<Item.Title>{site}</Item.Title>
							<Item.Description>{describe(site)}</Item.Description>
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
