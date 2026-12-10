<script lang="ts">
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let { settings }: { settings: SettingsState } = $props();
</script>

<Card.Root data-yomi-welcome>
	<Card.Header>
		<Card.Title>Welcome to Yomi</Card.Title>
		<Card.Description>Translate Japanese manga where you read it.</Card.Description>
	</Card.Header>
	<Card.Content>
		<ul class="flex list-disc flex-col gap-2 ps-5 text-sm">
			<li>Everything runs on this device. Images never leave it.</li>
			<li>Models download once from Hugging Face, when first needed.</li>
			<li>Pick a language and a translator, then hover over a page and press Translate.</li>
		</ul>
	</Card.Content>
	<Card.Footer>
		<Button onclick={() => settings.update({ onboarded: true })}>Get started</Button>
	</Card.Footer>
</Card.Root>
