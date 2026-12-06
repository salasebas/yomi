<script lang="ts">
	import { HONORIFICS, MAX_NOTES_LENGTH, TONES, type TranslationNotes } from '@yomi/engine';
	import { untrack } from 'svelte';
	import * as Field from '@yomi/svelte-ui/components/field';
	import * as Select from '@yomi/svelte-ui/components/select';
	import { Textarea } from '@yomi/svelte-ui/components/textarea';

	let {
		notes,
		onChange
	}: { notes: TranslationNotes; onChange: (notes: TranslationNotes) => void } = $props();

	const id = $props.id();
	let text = $state(untrack(() => notes.text));
	let textarea = $state<HTMLTextAreaElement | null>(null);

	$effect(() => {
		const saved = notes.text;
		// A background tab keeps its activeElement, so only a focused document counts as typing.
		if (!document.hasFocus() || document.activeElement !== textarea) text = saved;
	});

	const HONORIFIC_LABELS: Record<TranslationNotes['honorifics'], string> = {
		auto: 'Let the model decide',
		keep: 'Keep -san, -kun, -chan',
		drop: 'Drop them'
	};

	const TONE_LABELS: Record<TranslationNotes['tone'], string> = {
		auto: 'Let the model decide',
		casual: 'Casual',
		formal: 'Formal'
	};

	function setHonorifics(value: string): void {
		const honorifics = HONORIFICS.find((option) => option === value);
		if (honorifics) onChange({ ...notes, honorifics });
	}

	function setTone(value: string): void {
		const tone = TONES.find((option) => option === value);
		if (tone) onChange({ ...notes, tone });
	}
</script>

<div class="grid grid-cols-2 gap-6">
	<Field.Field>
		<Field.Label for="{id}-honorifics">Honorifics</Field.Label>
		<Select.Root type="single" bind:value={() => notes.honorifics, setHonorifics}>
			<Select.Trigger id="{id}-honorifics" class="w-full">
				{HONORIFIC_LABELS[notes.honorifics]}
			</Select.Trigger>
			<Select.Content>
				<Select.Group>
					{#each HONORIFICS as option (option)}
						<Select.Item value={option} label={HONORIFIC_LABELS[option]} />
					{/each}
				</Select.Group>
			</Select.Content>
		</Select.Root>
	</Field.Field>
	<Field.Field>
		<Field.Label for="{id}-tone">Tone</Field.Label>
		<Select.Root type="single" bind:value={() => notes.tone, setTone}>
			<Select.Trigger id="{id}-tone" class="w-full">{TONE_LABELS[notes.tone]}</Select.Trigger>
			<Select.Content>
				<Select.Group>
					{#each TONES as option (option)}
						<Select.Item value={option} label={TONE_LABELS[option]} />
					{/each}
				</Select.Group>
			</Select.Content>
		</Select.Root>
	</Field.Field>
</div>
<Field.Field>
	<Field.Label for="{id}-text">Notes</Field.Label>
	<Textarea
		id="{id}-text"
		maxlength={MAX_NOTES_LENGTH}
		placeholder="Mizuki talks like a polite club president."
		bind:ref={textarea}
		bind:value={text}
		oninput={() => onChange({ ...notes, text })}
	/>
	<Field.Description>
		{text.length}/{MAX_NOTES_LENGTH} characters. Only the local model follows these notes; Chrome's translator
		takes no instructions.
	</Field.Description>
</Field.Field>
