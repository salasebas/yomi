<script lang="ts">
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import * as Tabs from '@yomi/svelte-ui/components/tabs';
	import { scroll } from 'motion';
	import { MediaQuery } from 'svelte/reactivity';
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

	const STAGES = [
		{
			id: 'detect',
			tab: 'Detect',
			title: 'Find every bubble',
			body: 'The detector marks speech bubbles and blocks of text.',
			facts: ['RT-DETR', '11 MB', 'Apache-2.0']
		},
		{
			id: 'read',
			tab: 'Read',
			title: 'Read the Japanese',
			body: 'manga-ocr reads the bubbles in manga reading order.',
			facts: ['manga-ocr', '79 to 117 MB', 'Apache-2.0']
		},
		{
			id: 'translate',
			tab: 'Translate',
			title: 'Translate the text',
			body: 'Qwen3 reads the whole page and keeps a glossary so names stay consistent.',
			facts: ['Chrome or Qwen3 4B', 'Text only']
		},
		{
			id: 'clean',
			tab: 'Clean',
			title: 'Paint out the original',
			body: 'Yomi fills plain bubbles and uses MI-GAN to restore artwork behind text.',
			facts: ['MI-GAN', '27 MB', 'MIT']
		},
		{
			id: 'letter',
			tab: 'Letter',
			title: 'Letter it in place',
			body: 'Yomi fits the translation inside each bubble and draws it over the page.',
			facts: ['Comic Neue', 'OFL']
		}
	] as const satisfies readonly [Stage, ...Stage[]];

	let active = $state<StageId>('detect');
	let panel: HTMLDivElement;
	let scrollRange: readonly number[] = [];
	const canPin = new MediaQuery('(prefers-reduced-motion: no-preference) and (min-height: 42rem)');

	function trackStages(target: HTMLDivElement) {
		const top = Number.parseFloat(getComputedStyle(panel).insetBlockStart);
		const stop = scroll(
			(progress, { y }) => {
				scrollRange = y.offset;
				const index = Math.min(STAGES.length - 1, Math.floor(progress * STAGES.length));
				const stage = STAGES[index];
				if (stage) active = stage.id;
			},
			{ target, offset: [`start ${top}px`, `end ${top}px`] }
		);
		return () => {
			stop();
			scrollRange = [];
		};
	}

	function selectStage(value: string) {
		const index = STAGES.findIndex((stage) => stage.id === value);
		const stage = STAGES[index];
		if (!stage) return;
		active = stage.id;
		const [start, end] = scrollRange;
		if (start !== undefined && end !== undefined) {
			window.scrollTo({
				top: start + ((index + 0.5) / STAGES.length) * (end - start),
				behavior: 'instant'
			});
		}
	}
</script>

<section class="content-column flex flex-col gap-12" aria-labelledby="pipeline">
	<SectionHeading id="pipeline" eyebrow="Under the hood" title="Five steps, all in your browser.">
		See what Yomi produced at each step of the demo above.
	</SectionHeading>

	<div class="pipeline-scroll" class:scroll-enabled={canPin.current}>
		<div class="pipeline-panel" bind:this={panel}>
			<Tabs.Root bind:value={() => active, selectStage} activationMode="manual" class="gap-6">
				<Tabs.List
					aria-label="Pipeline stages"
					class="flex-wrap justify-start rounded-2xl group-data-horizontal/tabs:h-auto"
				>
					{#each STAGES as stage, index (stage.id)}
						<Tabs.Trigger value={stage.id}>
							<span class="text-muted-foreground tabular-nums">{index + 1}</span>
							{stage.tab}
						</Tabs.Trigger>
					{/each}
				</Tabs.List>

				{#each STAGES as stage (stage.id)}
					{@const image =
						stage.id === 'clean'
							? DEMO.cleaned
							: stage.id === 'letter'
								? DEMO.translated.en
								: DEMO.original}
					<Tabs.Content
						value={stage.id}
						class="grid items-start gap-5 focus-visible:outline focus-visible:outline-ring md:grid-cols-2 md:gap-12"
					>
						<div class="flex flex-col gap-3 md:gap-5">
							<h3 class="text-2xl font-semibold tracking-tight">{stage.title}</h3>
							<p class="text-base text-pretty text-muted-foreground">{stage.body}</p>
							<div class="flex flex-wrap gap-2">
								{#each stage.facts as fact (fact)}
									<Badge variant="secondary">{fact}</Badge>
								{/each}
							</div>

							{#if stage.id === 'read' || stage.id === 'translate'}
								<ol
									class="flex max-h-24 flex-col gap-2 overflow-y-auto border-bs pe-2 pbs-3 md:max-h-56"
								>
									{#each DEMO.regions as region, index (index)}
										<li class="flex items-start gap-3">
											<span
												class="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular-nums"
												>{index + 1}</span
											>
											<span class="flex flex-col gap-1 pbs-0.5">
												<span lang="ja">{region.source}</span>
												{#if stage.id === 'translate'}
													<span class="text-muted-foreground">{region.translation.en}</span>
												{/if}
											</span>
										</li>
									{/each}
								</ol>
							{/if}
						</div>

						<div
							class="-order-1 mx-auto w-fit max-w-full overflow-clip rounded-2xl border bg-card md:order-none"
						>
							<div class="relative">
								<img
									src={image}
									width={DEMO.width}
									height={DEMO.height}
									alt="{DEMO.title} after the {stage.tab.toLowerCase()} step"
									class="pipeline-preview h-auto w-auto max-w-full"
									loading="lazy"
								/>
								{#if active === stage.id && (stage.id === 'detect' || stage.id === 'read')}
									<RegionBoxes numbered={stage.id === 'read'} class="absolute inset-0" />
								{/if}
							</div>
						</div>
					</Tabs.Content>
				{/each}
			</Tabs.Root>
		</div>
		{#if canPin.current}
			<div class="pipeline-distance" aria-hidden="true" {@attach trackStages}></div>
		{/if}
	</div>
</section>

<style>
	.pipeline-scroll {
		--scroll-distance: clamp(35rem, 110svh, 70rem);
		position: relative;
	}

	.scroll-enabled::after {
		content: '';
		display: block;
		block-size: var(--scroll-distance);
	}

	.scroll-enabled .pipeline-panel {
		position: sticky;
		inset-block-start: calc(var(--spacing) * 18);
	}

	.pipeline-distance {
		position: absolute;
		inset-block-start: 0;
		block-size: var(--scroll-distance);
		pointer-events: none;
	}

	.pipeline-preview {
		max-block-size: min(32svh, 24rem);
	}

	@media (min-width: 48rem) {
		.pipeline-preview {
			max-block-size: min(66svh, 34rem);
		}
	}
</style>
