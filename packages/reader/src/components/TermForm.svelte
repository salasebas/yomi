<script lang="ts">
	import {
		GlossaryTerm,
		MAX_TERM_LENGTH,
		MAX_TERM_NOTE_LENGTH,
		type TranslatedPage
	} from '@yomi/engine';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import { Checkbox } from '@yomi/svelte-ui/components/checkbox';
	import * as Field from '@yomi/svelte-ui/components/field';
	import { Input } from '@yomi/svelte-ui/components/input';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';

	let {
		page,
		site,
		onSave,
		onCancel
	}: {
		page: TranslatedPage;
		site: string;
		onSave: (term: GlossaryTerm) => Promise<void>;
		onCancel: () => void;
	} = $props();

	const id = $props.id();
	let source = $state('');
	let target = $state('');
	let note = $state('');
	let onlyThisSite = $state(false);
	let saving = $state(false);
	let error = $state<string>();

	let bubbles = $state<HTMLElement | null>(null);

	/** The text selected in a bubble becomes the term, also inside the extension's shadow root. */
	$effect(() => {
		const list = bubbles;
		if (!list) return;
		const root = list.getRootNode();
		const shadowRoots = root instanceof ShadowRoot ? [root] : [];
		const onSelectionChange = () => {
			const [range] = document.getSelection()?.getComposedRanges({ shadowRoots }) ?? [];
			if (!range || range.collapsed) return;
			if (!list.contains(range.startContainer) || !list.contains(range.endContainer)) return;
			const selected = document.createRange();
			selected.setStart(range.startContainer, range.startOffset);
			selected.setEnd(range.endContainer, range.endOffset);
			const text = selected.toString().trim();
			if (text) source = text.slice(0, MAX_TERM_LENGTH);
		};
		document.addEventListener('selectionchange', onSelectionChange);
		return () => document.removeEventListener('selectionchange', onSelectionChange);
	});

	async function save(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		const term = GlossaryTerm.safeParse({ source, target, note, site: onlyThisSite ? site : '' });
		if (!term.success) {
			error = 'Write the term and its translation.';
			return;
		}
		saving = true;
		error = undefined;
		try {
			await onSave(term.data);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
			saving = false;
		}
	}
</script>

<Card.Root
	size="sm"
	class="w-80"
	onkeydown={(event) => {
		if (event.key === 'Escape') onCancel();
	}}
>
	<Card.Header>
		<Card.Title>Add a term</Card.Title>
		<Card.Description>Select a name in a bubble, then write its translation.</Card.Description>
	</Card.Header>
	<Card.Content>
		<div class="flex flex-col gap-4">
			<ol
				bind:this={bubbles}
				class="flex max-h-40 flex-col gap-2 overflow-y-auto select-text"
				aria-label="Bubbles on this page"
			>
				{#each page.regions as region, index (index)}
					<li class="flex flex-col">
						<span lang="ja">{region.source}</span>
						<span class="text-muted-foreground">{region.translation}</span>
					</li>
				{/each}
			</ol>
			<form id="{id}-form" onsubmit={save}>
				<Field.Group>
					<Field.Field>
						<Field.Label for="{id}-source">Term</Field.Label>
						<Input id="{id}-source" lang="ja" maxlength={MAX_TERM_LENGTH} bind:value={source} />
					</Field.Field>
					<Field.Field>
						<Field.Label for="{id}-target">Translation</Field.Label>
						<Input id="{id}-target" maxlength={MAX_TERM_LENGTH} bind:value={target} />
					</Field.Field>
					<Field.Field>
						<Field.Label for="{id}-note">Note</Field.Label>
						<Input
							id="{id}-note"
							maxlength={MAX_TERM_NOTE_LENGTH}
							placeholder="Optional, for the local model"
							bind:value={note}
						/>
					</Field.Field>
					<Field.Field orientation="horizontal">
						<Checkbox id="{id}-site" bind:checked={onlyThisSite} />
						<Field.Label for="{id}-site">Only on {site}</Field.Label>
					</Field.Field>
					{#if error}
						<Field.Error>{error}</Field.Error>
					{/if}
				</Field.Group>
			</form>
		</div>
	</Card.Content>
	<Card.Footer>
		<div class="flex w-full justify-end gap-2">
			<Button variant="ghost" size="sm" onclick={onCancel}>Cancel</Button>
			<Button type="submit" form="{id}-form" size="sm" disabled={saving}>
				{#if saving}<Spinner />{/if}
				Save and translate
			</Button>
		</div>
	</Card.Footer>
</Card.Root>
