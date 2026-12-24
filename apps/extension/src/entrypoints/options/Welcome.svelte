<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let { settings }: { settings: SettingsState } = $props();
</script>

<Card.Root size="sm" data-yomi-welcome>
	<Card.Header>
		<Card.Title>Welcome to Yomi</Card.Title>
		<Card.Description>
			Pick a language and a translator, then hover over a manga page and press Translate.
		</Card.Description>
		<Card.Action>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label="Dismiss welcome"
				title="Dismiss welcome"
				onclick={() => settings.update({ onboarded: true })}
			>
				<XIcon />
			</Button>
		</Card.Action>
	</Card.Header>
	<Card.Content>
		<p class="text-pretty text-muted-foreground">
			Images never leave your device: finding the text, reading it, removing it and lettering the
			translation all run here. The first time, Yomi downloads its models from Hugging Face and
			checks each file before use.
		</p>
	</Card.Content>
</Card.Root>
