<script lang="ts">
	import CheckIcon from '@lucide/svelte/icons/check';
	import { LINKS, issue } from '../../landing/links';
	import SectionHeading from './SectionHeading.svelte';

	interface Entry {
		readonly issue: number;
		readonly title: string;
		readonly detail: string;
	}

	const shipped: readonly Entry[] = [
		{
			issue: 3,
			title: 'Translate a Japanese page in place',
			detail: 'Detection, OCR and lettering on any site.'
		},
		{
			issue: 5,
			title: 'Clean text over artwork',
			detail: 'An inpainting model where a fill is not enough.'
		},
		{ issue: 7, title: 'A local model', detail: 'Qwen3 4B on WebGPU, with series context.' },
		{
			issue: 8,
			title: 'Translate a site as you scroll',
			detail: 'With saved results for pages you revisit.'
		},
		{
			issue: 9,
			title: 'Settings and a model manager',
			detail: 'Downloads that resume, and one place to clear them.'
		},
		{
			issue: 13,
			title: 'Faster pages',
			detail: 'Text read 9 times faster, with a cached decoder.'
		},
		{
			issue: 17,
			title: 'Translate any area',
			detail: 'For readers that draw on a canvas or block the image.'
		},
		{
			issue: 6,
			title: 'Your own API key',
			detail: 'Gemini, OpenAI-compatible, Ollama, LM Studio. Text only.'
		},
		{ issue: 21, title: 'Leave sound effects', detail: 'A setting translates the bubbles only.' },
		{
			issue: 23,
			title: 'Download translated pages',
			detail: 'One PNG or a ZIP of translated images.'
		},
		{ issue: 25, title: 'History', detail: 'What you translated, and how long it is kept.' },
		{
			issue: 16,
			title: 'Right-click and shortcuts',
			detail: 'Translate the image under the pointer, or the whole page.'
		},
		{
			issue: 19,
			title: 'Glossary and notes',
			detail: 'Set terms for Chrome and Qwen3, and honorifics and tone for Qwen3.'
		},
		{
			issue: 22,
			title: 'Lettering settings',
			detail: 'Three fonts, capitals, a smallest size and the outline.'
		},
		{
			issue: 18,
			title: 'Fix a bubble by hand',
			detail: 'Edit a line, add a missed bubble, remove a wrong one.'
		}
	];

	const next: readonly Entry[] = [
		{
			issue: 10,
			title: 'Chrome Web Store',
			detail: 'Install in one click, with automatic updates.'
		},
		{
			issue: 4,
			title: 'Korean and Chinese',
			detail: 'Manhwa and manhua, with an OCR model for each.'
		},
		{
			issue: 39,
			title: 'Faster local translation',
			detail: 'Now the slowest step: a quicker setup or a lighter model.'
		}
	];

	const later: readonly Entry[] = [
		{ issue: 20, title: 'Selectable Japanese', detail: 'So Yomitan and 10ten work on manga.' },
		{
			issue: 24,
			title: 'Open files from your device',
			detail: 'Folders, CBZ and PDF, never uploaded.'
		}
	];

	const columns = [
		{ label: 'Shipped', entries: shipped, done: true, wide: false },
		{ label: 'Next', entries: next, done: false, wide: false },
		{ label: 'Later', entries: later, done: false, wide: true }
	];
</script>

<section class="flex flex-col gap-12" aria-labelledby="roadmap">
	<SectionHeading id="roadmap" title="Roadmap" />

	<div class="grid grid-steps items-start gap-x-4 gap-y-10">
		{#each columns as column (column.label)}
			<div class="flex flex-col gap-3" class:col-span-full={column.wide}>
				<h3 class="flex items-baseline gap-2 ps-2 text-sm font-medium">
					{column.label}
					<span class="text-muted-foreground tabular-nums">{column.entries.length}</span>
				</h3>
				<ul class={column.wide ? 'grid grid-steps gap-2' : 'flex flex-col gap-2'}>
					{#each column.entries as entry (entry.issue)}
						<li class="grid">
							<a
								href={issue(entry.issue)}
								class="flex gap-3 rounded-2xl border bg-card p-4 transition-colors hover:bg-muted"
							>
								{#if column.done}
									<CheckIcon class="mbs-0.5 size-4 shrink-0 text-primary" />
								{:else}
									<span
										aria-hidden="true"
										class="mbs-0.5 size-4 shrink-0 rounded-full border-2 border-dashed border-muted-foreground"
									></span>
								{/if}
								<span class="flex flex-col gap-1">
									<span class="text-sm font-medium">{entry.title}</span>
									<span class="text-sm text-pretty text-muted-foreground">{entry.detail}</span>
								</span>
								<span class="ms-auto text-xs text-muted-foreground tabular-nums"
									>#{entry.issue}</span
								>
							</a>
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	</div>

	<p class="text-sm text-muted-foreground">
		Something missing? <a
			class="text-primary underline-offset-4 hover:underline"
			href={LINKS.issues}>Open an issue</a
		>.
	</p>
</section>
