<script lang="ts">
	import { LANGUAGE_NAMES } from '@yomi/engine';
	import * as Table from '@yomi/svelte-ui/components/table';
	import { READING_ACCURACY } from '../../playground/reading-accuracy';

	const errorRate = (edits: number, characters: number) =>
		`${((edits / characters) * 100).toFixed(2)}%`;
</script>

<Table.Root>
	<Table.Caption class="text-start">
		Characters Yomi reads wrong on the pages below that have a reference text.
		<a
			class="underline underline-offset-4"
			href="https://github.com/salasebas/yomi/blob/main/apps/web/tests/README.md">How we measure</a
		>
	</Table.Caption>
	<Table.Header>
		<Table.Row>
			<Table.Head>Language</Table.Head>
			<Table.Head class="text-end">Error rate</Table.Head>
			<Table.Head class="text-end">Characters</Table.Head>
		</Table.Row>
	</Table.Header>
	<Table.Body>
		{#each READING_ACCURACY as { language, characters, edits } (language)}
			<Table.Row>
				<Table.Cell>{LANGUAGE_NAMES[language]}</Table.Cell>
				<Table.Cell class="text-end">
					<span class="tabular-nums">{errorRate(edits, characters)}</span>
				</Table.Cell>
				<Table.Cell class="text-end">
					<span class="text-muted-foreground tabular-nums">{characters.toLocaleString('en')}</span>
				</Table.Cell>
			</Table.Row>
		{/each}
	</Table.Body>
</Table.Root>
