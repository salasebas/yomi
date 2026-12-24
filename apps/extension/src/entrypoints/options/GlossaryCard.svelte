<script lang="ts">
	import { GlossaryEditor, TranslationNotesFields } from '@yomi/reader';
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Field from '@yomi/svelte-ui/components/field';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let { settings }: { settings: SettingsState } = $props();
</script>

<Card.Root size="sm">
	<Card.Header>
		<Card.Title>Translation notes</Card.Title>
		<Card.Description>How the local model translates every page.</Card.Description>
	</Card.Header>
	<Card.Content>
		<Field.Group>
			<TranslationNotesFields
				notes={settings.current.notes}
				onChange={(notes) => void settings.update({ notes })}
			/>
		</Field.Group>
	</Card.Content>
</Card.Root>

<Card.Root size="sm">
	<Card.Header>
		<Card.Title>Glossary</Card.Title>
		<Card.Description>
			Chrome’s translator and Qwen3 use these terms. Select Add a term on a translated image to save
			a name.
		</Card.Description>
	</Card.Header>
	<Card.Content>
		<GlossaryEditor />
	</Card.Content>
</Card.Root>
