<script lang="ts">
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import * as Tabs from '@yomi/svelte-ui/components/tabs';
	import { DEMO } from '../../landing/demo';
	import RegionBoxes from './RegionBoxes.svelte';
	import SectionHeading from './SectionHeading.svelte';

	type StageId = 'detect' | 'read' | 'translate' | 'clean' | 'letter';

	interface Stage {
		readonly id: StageId;
		readonly tab: string;
		readonly title: string;
		readonly body: string;
		readonly facts: readonly string[];
	}

	const STAGES: readonly Stage[] = [
		{
			id: 'detect',
			tab: 'Detect',
			title: 'Find every bubble',
			body: 'An RT-DETR detector marks each bubble and each block of text. A long webtoon strip is cut into overlapping tiles first.',
			facts: ['RT-DETR', '11 MB', 'Apache-2.0']
		},
		{
			id: 'read',
			tab: 'Read',
			title: 'Read the Japanese',
			body: 'manga-ocr reads the vertical text of each bubble, in the order manga is read: right to left, then top to bottom.',
			facts: ['manga-ocr', '79 to 117 MB', 'Apache-2.0']
		},
		{
			id: 'translate',
			tab: 'Translate',
			title: 'Translate the whole page',
			body: 'Chrome’s built-in translator, or Qwen3 4B on your GPU. The local model gets the whole page at once, with a summary and a glossary of the series so far, so names stay the same from page to page.',
			facts: ['Chrome or Qwen3 4B', 'Text only']
		},
		{
			id: 'clean',
			tab: 'Clean',
			title: 'Paint out the original',
			body: 'Most bubbles are one color, so a flat fill is enough. Where text sits over artwork, MI-GAN paints in what it covered.',
			facts: ['MI-GAN', '27 MB', 'MIT']
		},
		{
			id: 'letter',
			tab: 'Letter',
			title: 'Letter it in place',
			body: 'The font size steps down until the translation fits its bubble. It is drawn on a layer over the page, which stays as the site served it.',
			facts: ['Comic Neue', 'OFL']
		}
	];

	let active = $state<StageId>('detect');
	const stage = $derived(STAGES.find((candidate) => candidate.id === active) ?? STAGES[0]);
	const image = $derived(
		active === 'clean' ? DEMO.cleaned : active === 'letter' ? DEMO.translated.en : DEMO.original
	);
</script>

<section class="content-column flex flex-col gap-12" aria-labelledby="pipeline">
	<SectionHeading id="pipeline" eyebrow="Under the hood" title="Five steps, all in your browser.">
		The page at the top of this site, as Yomi's engine saw it at each step. Nothing here is a
		mockup: these are the boxes, the text and the images it produced.
	</SectionHeading>

	<Tabs.Root bind:value={active} class="flex flex-col gap-8">
		<div class="overflow-fade-x">
			<Tabs.List aria-label="Pipeline stages">
				{#each STAGES as candidate, index (candidate.id)}
					<Tabs.Trigger value={candidate.id}>
						<span class="text-muted-foreground tabular-nums">{index + 1}</span>
						{candidate.tab}
					</Tabs.Trigger>
				{/each}
			</Tabs.List>
		</div>

		<div class="with-sidebar items-start gap-x-12 gap-y-8">
			<div class="flex sidebar-side flex-col gap-5">
				<h3 class="text-2xl font-semibold tracking-tight">{stage.title}</h3>
				<p class="text-pretty text-muted-foreground">{stage.body}</p>
				<div class="flex flex-wrap gap-2">
					{#each stage.facts as fact (fact)}
						<Badge variant="secondary">{fact}</Badge>
					{/each}
				</div>

				{#if active === 'read' || active === 'translate'}
					<ol class="flex max-h-96 flex-col gap-2 overflow-y-auto border-bs pe-2 pbs-5 text-sm">
						{#each DEMO.regions as region, index (index)}
							<li class="flex items-start gap-3">
								<span
									class="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular-nums"
									>{index + 1}</span
								>
								<span class="flex flex-col gap-1 pbs-0.5">
									<span lang="ja">{region.source}</span>
									{#if active === 'translate'}
										<span class="text-muted-foreground">{region.translation.en}</span>
									{/if}
								</span>
							</li>
						{/each}
					</ol>
				{/if}
			</div>

			<div class="sidebar-main">
				<div class="mx-auto grid max-w-md overflow-clip rounded-2xl border bg-card">
					<img
						src={image}
						width={DEMO.width}
						height={DEMO.height}
						alt="{DEMO.title} after the {stage.tab.toLowerCase()} step"
						class="col-start-1 row-start-1 h-auto w-full"
						loading="lazy"
					/>
					{#if active === 'detect' || active === 'read'}
						{#key active}
							<RegionBoxes numbered={active === 'read'} class="col-start-1 row-start-1" />
						{/key}
					{/if}
				</div>
			</div>
		</div>
	</Tabs.Root>
</section>
