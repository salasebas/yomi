<script lang="ts">
	import { Button } from '@yomi/svelte-ui/components/button';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let { settings }: { settings: SettingsState } = $props();
</script>

<section
	data-yomi-welcome
	class="flex flex-col items-start gap-4 rounded-2xl bg-muted p-4 text-sm text-pretty"
>
	<div class="flex flex-col gap-1">
		<h2 class="font-medium">Welcome to Yomi</h2>
		<p class="text-muted-foreground">
			Pick a language and a translator, then hover over a manga page and press Translate.
		</p>
		<p class="text-muted-foreground">
			Images never leave your device: finding the text, reading it, removing it and lettering the
			translation all run here. The first time, Yomi downloads its models from Hugging Face and
			checks each file before use.
		</p>
	</div>
	<Button size="sm" onclick={() => settings.update({ onboarded: true })}>Get started</Button>
</section>
