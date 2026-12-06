<script lang="ts">
	import DownloadIcon from '@lucide/svelte/icons/download';
	import UploadIcon from '@lucide/svelte/icons/upload';
	import XIcon from '@lucide/svelte/icons/x';
	import {
		deleteGlossaryTerm,
		GlossaryFileError,
		GlossaryTerm,
		listGlossaryTerms,
		MAX_TERM_LENGTH,
		MAX_TERM_NOTE_LENGTH,
		parseGlossaryFile,
		putGlossaryTerms,
		serializeGlossary,
		watchGlossary
	} from '@yomi/engine';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Field from '@yomi/svelte-ui/components/field';
	import { Input } from '@yomi/svelte-ui/components/input';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { onMount } from 'svelte';

	const id = $props.id();
	let terms = $state<GlossaryTerm[]>();
	let source = $state('');
	let target = $state('');
	let note = $state('');
	let site = $state('');
	let error = $state<string>();
	let status = $state<string>();
	let fileInput = $state<HTMLInputElement | null>(null);

	async function refresh(): Promise<void> {
		terms = await listGlossaryTerms();
	}

	onMount(() => {
		void refresh();
		return watchGlossary(() => void refresh());
	});

	/** The hostname pages report for `value`, which may be an address or a hostname with a port. */
	function hostnameOf(value: string): string | undefined {
		const site = value.trim();
		if (!site) return '';
		if (/\s/.test(site)) return undefined;
		return URL.parse(site.includes('://') ? site : `https://${site}`)?.hostname;
	}

	async function add(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		const hostname = hostnameOf(site);
		if (hostname === undefined) {
			error = `${site} is not a site address.`;
			return;
		}
		const term = GlossaryTerm.safeParse({ source, target, note, site: hostname });
		if (!term.success) {
			error = 'Write the term and its translation.';
			return;
		}
		error = undefined;
		await putGlossaryTerms([term.data]);
		source = '';
		target = '';
		note = '';
		status = `Added ${term.data.source}.`;
		await refresh();
	}

	async function remove(term: GlossaryTerm): Promise<void> {
		await deleteGlossaryTerm(term);
		status = `Removed ${term.source}.`;
		await refresh();
	}

	function exportFile(): void {
		const url = URL.createObjectURL(
			new Blob([serializeGlossary(terms ?? [])], { type: 'application/json' })
		);
		const link = document.createElement('a');
		link.href = url;
		link.download = 'yomi-glossary.json';
		link.click();
		URL.revokeObjectURL(url);
	}

	async function importFile(file: File | undefined): Promise<void> {
		if (!file) return;
		try {
			const imported = parseGlossaryFile(await file.text());
			await putGlossaryTerms(imported);
			error = undefined;
			status = `Imported ${imported.length} ${imported.length === 1 ? 'term' : 'terms'}.`;
			await refresh();
		} catch (cause) {
			if (!(cause instanceof GlossaryFileError)) throw cause;
			error = cause.message;
		} finally {
			if (fileInput) fileInput.value = '';
		}
	}
</script>

<div class="flex flex-col gap-6">
	{#if terms?.length === 0}
		<p class="text-sm text-muted-foreground">No terms yet.</p>
	{:else if terms}
		<Item.Group aria-label="Glossary terms">
			{#each terms as term (`${term.site}\u0000${term.source}`)}
				<Item.Root variant="outline" size="xs">
					<Item.Content>
						<Item.Title><span lang="ja">{term.source}</span> → {term.target}</Item.Title>
						<Item.Description>
							{[term.site || 'Every site', term.note].filter(Boolean).join(' · ')}
						</Item.Description>
					</Item.Content>
					<Item.Actions>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label="Remove {term.source}"
							onclick={() => remove(term)}
						>
							<XIcon />
						</Button>
					</Item.Actions>
				</Item.Root>
			{/each}
		</Item.Group>
	{/if}

	<form onsubmit={add}>
		<Field.Group>
			<div class="grid grid-cols-2 gap-4">
				<Field.Field>
					<Field.Label for="{id}-source">Term</Field.Label>
					<Input
						id="{id}-source"
						lang="ja"
						placeholder="相川"
						maxlength={MAX_TERM_LENGTH}
						bind:value={source}
					/>
				</Field.Field>
				<Field.Field>
					<Field.Label for="{id}-target">Translation</Field.Label>
					<Input
						id="{id}-target"
						placeholder="Aikawa"
						maxlength={MAX_TERM_LENGTH}
						bind:value={target}
					/>
				</Field.Field>
			</div>
			<Field.Field>
				<Field.Label for="{id}-note">Note</Field.Label>
				<Input
					id="{id}-note"
					placeholder="Optional, for the local model"
					maxlength={MAX_TERM_NOTE_LENGTH}
					bind:value={note}
				/>
			</Field.Field>
			<Field.Field>
				<Field.Label for="{id}-site">Site</Field.Label>
				<Input id="{id}-site" placeholder="Every site" bind:value={site} />
				<Field.Description
					>A hostname such as reader.example, or empty for every site.</Field.Description
				>
			</Field.Field>
			{#if error}
				<Field.Error>{error}</Field.Error>
			{/if}
			<div class="flex flex-wrap items-center gap-2">
				<Button type="submit" size="sm">Add term</Button>
				<Button variant="outline" size="sm" onclick={() => fileInput?.click()}>
					<UploadIcon />
					Import
				</Button>
				<Button variant="outline" size="sm" disabled={!terms?.length} onclick={exportFile}>
					<DownloadIcon />
					Export
				</Button>
				<p class="text-sm text-muted-foreground" role="status">{status}</p>
			</div>
		</Field.Group>
	</form>
	<Input
		type="file"
		class="hidden"
		accept="application/json,.json"
		aria-label="Glossary file to import"
		bind:ref={fileInput}
		onchange={(event) => importFile(event.currentTarget.files?.[0])}
	/>
</div>
