<script lang="ts">
	import { GlossaryEditor, TranslationNotesFields } from '@yomi/reader';
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Field from '@yomi/svelte-ui/components/field';
	import type { SettingsState } from '@/lib/settings-state.svelte';

	let { settings }: { settings: SettingsState } = $props();
</script>

<Card.Root>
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

<Card.Root>
	<Card.Header>
		<Card.Title>Glossary</Card.Title>
		<Card.Description>
			Names and terms translated the same way on every page. You can also add one from a translated
			page with its Add a term button.
		</Card.Description>
	</Card.Header>
	<Card.Content>
		<GlossaryEditor />
	</Card.Content>
</Card.Root>
