<script lang="ts">
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let { settings }: { settings: SettingsState } = $props();
</script>

<Card.Root data-yomi-welcome>
	<Card.Header>
		<Card.Title>Welcome to Yomi</Card.Title>
		<Card.Description
			>Yomi translates Japanese, Korean and Chinese comics where you read them, on this device.</Card.Description
		>
	</Card.Header>
	<Card.Content>
		<ul class="flex list-disc flex-col gap-2 ps-5 text-sm">
			<li>
				Images never leave your device. Finding text, reading it, removing it and lettering the
				translation all run here.
			</li>
			<li>
				Yomi downloads its models from Hugging Face the first time it needs them and checks each
				file before use.
			</li>
			<li>
				Pick a language and a translator below, then hover over a comic page and press Translate.
				For Korean or Chinese, set the site's language from Yomi's toolbar button first.
			</li>
		</ul>
	</Card.Content>
	<Card.Footer>
		<Button onclick={() => settings.update({ onboarded: true })}>Get started</Button>
	</Card.Footer>
</Card.Root>
