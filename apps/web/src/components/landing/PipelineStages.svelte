<script lang="ts">
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Progress } from '@yomi/svelte-ui/components/progress';
	import { animate, scroll, type AnimationPlaybackControls } from 'motion';
	import { MediaQuery } from 'svelte/reactivity';
	import { DEMO } from '../../landing/demo';
	import SectionHeading from './SectionHeading.svelte';

	interface Stage {
		readonly id: 'detect' | 'read' | 'translate' | 'clean' | 'letter';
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
			body: 'The detector scans the page and marks speech bubbles and blocks of text.',
			facts: ['RT-DETR', '11 MB', 'Apache-2.0']
		},
		{
			id: 'read',
			tab: 'Read',
			title: 'Read the Japanese',
			body: 'manga-ocr reads each bubble right to left, top to bottom, the way manga is read.',
			facts: ['manga-ocr', '86 to 117 MB', 'Apache-2.0']
		},
		{
			id: 'translate',
			tab: 'Translate',
			title: 'Translate the page',
			body: 'Qwen3 reads the whole page at once and keeps a glossary, so names stay consistent.',
			facts: ['Chrome, Qwen3 or your API key', 'Text only']
		},
		{
			id: 'clean',
			tab: 'Clean',
			title: 'Paint out the original',
			body: 'A text mask finds the letters, so bubbles keep their outlines. An inpainting model restores artwork behind text.',
			facts: ['Text mask and AOT-GAN', '89 MB', 'GPL-3.0']
		},
		{
			id: 'letter',
			tab: 'Letter',
			title: 'Letter it in place',
			body: 'Yomi fits the translation inside each bubble and draws it over the page, in the font, case and outline you pick.',
			facts: ['Three fonts', 'OFL']
		}
	] as const satisfies readonly [Stage, ...Stage[]];

	/** Share of each stage's scroll that animates; the rest holds the finished step. */
	const PLAY_SHARE = 0.75;
	/** How many bubbles paint at once while cleaning and lettering. */
	const BRUSH_OVERLAP = 3;
	const SCAN_BAND = 140;
	const LABEL_SIZE = Math.round(DEMO.width / 32);

	const regions = DEMO.regions.map((region) => {
		const x1 = Math.min(...region.texts.map((box) => box.x1));
		const y1 = Math.min(...region.texts.map((box) => box.y1));
		const x2 = Math.max(...region.texts.map((box) => box.x2));
		const y2 = Math.max(...region.texts.map((box) => box.y2));
		return {
			...region,
			y1,
			y2,
			cx: (x1 + x2) / 2,
			cy: (y1 + y2) / 2,
			labelY: y1,
			brush: Math.hypot(x2 - x1, y2 - y1) * 0.7 + 16
		};
	});
	const COUNT = regions.length;

	const readingPath = (() => {
		const lengths = regions.map((region, index) => {
			const previous = regions[index - 1];
			return previous ? Math.hypot(region.cx - previous.cx, region.cy - previous.cy) : 0;
		});
		const total = lengths.reduce((sum, length) => sum + length, 0);
		let travelled = 0;
		const arrivals = lengths.map((length) => (travelled += length) / total);
		return { points: regions.map(({ cx, cy }) => `${cx},${cy}`).join(' '), arrivals };
	})();

	const id = $props.id();
	const canPin = new MediaQuery('(prefers-reduced-motion: no-preference) and (min-height: 42rem)');
	const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)');

	let progress = $state(restingPoint(0));
	let scrollRange: readonly number[] = [];
	let tween: AnimationPlaybackControls | undefined;
	let panel: HTMLDivElement;

	const stageIndex = $derived(Math.min(STAGES.length - 1, Math.floor(progress * STAGES.length)));
	const stage = $derived(STAGES[stageIndex] ?? STAGES[0]);
	const detect = $derived(played(0));
	const read = $derived(played(1));
	const translate = $derived(played(2));
	const clean = $derived(played(3));
	const letter = $derived(played(4));

	const scanY = $derived(detect * (DEMO.height + SCAN_BAND) - SCAN_BAND / 2);
	const found = $derived(regions.filter((region) => scanY >= region.y2).length);
	const readCount = $derived(readingPath.arrivals.filter((arrival) => arrival <= read).length);
	const readHead = $derived(pointAlongPath(read));
	const translating = $derived(Math.min(COUNT - 1, Math.floor(translate * COUNT)));
	const cleaned = $derived(regions.filter((_, index) => brushed(clean, index) >= 1).length);
	const lettered = $derived(regions.filter((_, index) => brushed(letter, index) >= 1).length);

	function clamp01(value: number) {
		return Math.min(1, Math.max(0, value));
	}

	function easeOut(value: number) {
		return 1 - (1 - value) ** 3;
	}

	function restingPoint(index: number) {
		return (index + (1 + PLAY_SHARE) / 2) / STAGES.length;
	}

	function played(index: number) {
		return clamp01((progress * STAGES.length - index) / PLAY_SHARE);
	}

	function brushed(amount: number, index: number) {
		return clamp01((amount * (COUNT + BRUSH_OVERLAP) - index) / BRUSH_OVERLAP);
	}

	function scanned(region: (typeof regions)[number]) {
		return clamp01((scanY - region.y1) / (region.y2 - region.y1));
	}

	function reached(index: number) {
		return clamp01((read - (readingPath.arrivals[index] ?? 0)) / 0.03);
	}

	function pointAlongPath(amount: number) {
		const index = readingPath.arrivals.findIndex((arrival) => arrival >= amount);
		const to = regions[Math.max(0, index)] ?? regions[0];
		const from = regions[index - 1];
		if (!from || !to) return { x: to?.cx ?? 0, y: to?.cy ?? 0 };
		const start = readingPath.arrivals[index - 1] ?? 0;
		const end = readingPath.arrivals[index] ?? 1;
		const local = (amount - start) / (end - start);
		return { x: from.cx + (to.cx - from.cx) * local, y: from.cy + (to.cy - from.cy) * local };
	}

	function trackScroll(target: HTMLDivElement) {
		const top = Number.parseFloat(getComputedStyle(panel).insetBlockStart);
		const stop = scroll(
			(amount, { y }) => {
				scrollRange = y.offset;
				progress = amount;
			},
			{ target, offset: [`start ${top}px`, `end ${top}px`] }
		);
		return () => {
			stop();
			scrollRange = [];
		};
	}

	function goTo(index: number) {
		const target = restingPoint(index);
		const [start, end] = scrollRange;
		if (start !== undefined && end !== undefined) {
			window.scrollTo({ top: start + target * (end - start), behavior: 'smooth' });
			return;
		}
		tween?.stop();
		if (reducedMotion.current) {
			progress = target;
			return;
		}
		tween = animate(progress, target, {
			duration: 1.6,
			ease: [0.23, 1, 0.32, 1],
			onUpdate: (value) => (progress = value)
		});
	}
</script>

<section class="content-column flex flex-col gap-12" aria-labelledby="pipeline">
	<SectionHeading id="pipeline" eyebrow="Under the hood" title="Five steps, all in your browser.">
		Scroll to watch the demo page go through Yomi. Every frame is the engine's real output.
	</SectionHeading>

	<div class="pipeline-scroll" class:scroll-enabled={canPin.current}>
		<div class="pipeline-panel flex flex-col gap-6" bind:this={panel}>
			<ol class="grid grid-cols-5 gap-2" aria-label="Pipeline steps">
				{#each STAGES as step, index (step.id)}
					<li class="flex flex-col gap-2">
						<Progress value={played(index) * 100} class="h-1" aria-hidden="true" />
						<Button
							variant={index === stageIndex ? 'secondary' : 'ghost'}
							size="sm"
							class="justify-start"
							aria-current={index === stageIndex ? 'step' : undefined}
							onclick={() => goTo(index)}
						>
							<span class="text-muted-foreground tabular-nums">{index + 1}</span>
							<span class="max-sm:sr-only">{step.tab}</span>
						</Button>
					</li>
				{/each}
			</ol>

			<div class="grid items-center gap-5 md:grid-cols-2 md:gap-12">
				<div class="flex flex-col gap-5">
					{#key stage.id}
						<div class="swap-in flex flex-col gap-3">
							<h3 class="text-2xl font-semibold tracking-tight md:text-3xl">{stage.title}</h3>
							<p class="text-base text-pretty text-muted-foreground">{stage.body}</p>
							<div class="flex flex-wrap gap-2 max-sm:hidden">
								{#each stage.facts as fact (fact)}
									<Badge variant="secondary">{fact}</Badge>
								{/each}
							</div>
						</div>
					{/key}

					<div class="readout flex flex-col justify-center gap-2 rounded-3xl bg-muted p-5 md:p-6">
						{#if stage.id === 'detect'}
							<p class="text-5xl font-semibold tracking-tight tabular-nums">{found}</p>
							<p class="text-sm text-muted-foreground">of {COUNT} text regions found</p>
						{:else if stage.id === 'read'}
							{@const line = regions[Math.max(0, readCount - 1)]}
							{#key readCount}
								<p lang="ja" class="swap-in text-2xl font-medium text-balance">{line?.source}</p>
							{/key}
							<p class="text-sm text-muted-foreground tabular-nums">
								Bubble {Math.max(1, readCount)} of {COUNT}, in reading order
							</p>
						{:else if stage.id === 'translate'}
							{@const line = regions[translating]}
							{#key translating}
								<div class="swap-in flex flex-col gap-2">
									<p lang="ja" class="text-sm text-muted-foreground">{line?.source}</p>
									<p class="text-2xl font-medium text-balance">{line?.translation.en}</p>
								</div>
							{/key}
						{:else if stage.id === 'clean'}
							<p class="text-5xl font-semibold tracking-tight tabular-nums">{cleaned}</p>
							<p class="text-sm text-muted-foreground">of {COUNT} bubbles painted out</p>
						{:else if letter < 1}
							<p class="text-5xl font-semibold tracking-tight tabular-nums">{lettered}</p>
							<p class="text-sm text-muted-foreground">of {COUNT} bubbles lettered</p>
						{:else}
							<p class="swap-in text-2xl font-medium text-balance">
								Translated in {DEMO.seconds.en.toFixed(0)} seconds, on a laptop.
							</p>
							<p class="text-sm text-muted-foreground">The page never left it.</p>
						{/if}
					</div>
				</div>

				<div
					class="-order-1 mx-auto w-fit max-w-full overflow-clip rounded-2xl border bg-card md:order-none"
				>
					<svg
						viewBox="0 0 {DEMO.width} {DEMO.height}"
						class="pipeline-preview block max-w-full"
						role="img"
						aria-label="{DEMO.title} at the {stage.tab.toLowerCase()} step"
					>
						<defs>
							<radialGradient id="{id}-brush">
								<stop offset="0.72" stop-color="currentColor" />
								<stop offset="1" stop-color="currentColor" stop-opacity="0" />
							</radialGradient>
							<linearGradient id="{id}-scan" x1="0" y1="0" x2="0" y2="1">
								<stop class="scan-stop" offset="0" stop-opacity="0" />
								<stop class="scan-stop" offset="1" stop-opacity="0.35" />
							</linearGradient>
							{#each [{ name: 'clean', amount: clean }, { name: 'letter', amount: letter }] as layer (layer.name)}
								<mask
									class="alpha-mask"
									id="{id}-{layer.name}"
									maskUnits="userSpaceOnUse"
									x="0"
									y="0"
									width={DEMO.width}
									height={DEMO.height}
								>
									{#each regions as region, index (index)}
										<circle
											cx={region.cx}
											cy={region.cy}
											r={easeOut(brushed(layer.amount, index)) * region.brush}
											fill="url(#{id}-brush)"
										/>
									{/each}
									<rect
										width={DEMO.width}
										height={DEMO.height}
										fill="currentColor"
										opacity={clamp01((layer.amount - 0.9) / 0.1)}
									/>
								</mask>
							{/each}
						</defs>

						<image href={DEMO.original} width={DEMO.width} height={DEMO.height} />
						<image
							href={DEMO.cleaned}
							width={DEMO.width}
							height={DEMO.height}
							mask="url(#{id}-clean)"
						/>
						<image
							href={DEMO.translated.en}
							width={DEMO.width}
							height={DEMO.height}
							mask="url(#{id}-letter)"
						/>

						{#if detect > 0 && detect < 1}
							<rect
								y={scanY - SCAN_BAND}
								width={DEMO.width}
								height={SCAN_BAND}
								fill="url(#{id}-scan)"
							/>
							<line
								x1="0"
								x2={DEMO.width}
								y1={scanY}
								y2={scanY}
								class="stroke-primary"
								stroke-width="3"
							/>
						{/if}

						{#each regions as region, index (index)}
							{@const shown = 1 - brushed(clean, index)}
							{@const focused = stage.id === 'translate' && index === translating}
							{#each region.texts as box, part (part)}
								<rect
									x={box.x1}
									y={box.y1}
									width={box.x2 - box.x1}
									height={box.y2 - box.y1}
									rx="6"
									pathLength="1"
									stroke-dasharray="1"
									stroke-dashoffset={1 - scanned(region)}
									class="fill-primary stroke-primary"
									fill-opacity={scanned(region) * (focused ? 0.35 : 0.12)}
									stroke-width={focused ? 5 : 2.5}
									opacity={shown}
								/>
							{/each}
						{/each}

						{#if read > 0 && clean < 1}
							<polyline
								points={readingPath.points}
								pathLength="1"
								stroke-dasharray="1"
								stroke-dashoffset={1 - read}
								class="stroke-primary"
								fill="none"
								stroke-width="6"
								stroke-linecap="round"
								stroke-linejoin="round"
								opacity={0.8 * (1 - clamp01(clean * 3))}
							/>
							{#if read < 1}
								<circle
									cx={readHead.x}
									cy={readHead.y}
									r="22"
									class="fill-primary"
									opacity="0.25"
								/>
								<circle cx={readHead.x} cy={readHead.y} r="9" class="fill-primary" />
							{/if}
							{#each regions as region, index (index)}
								{@const pop = easeOut(reached(index))}
								<g
									opacity={pop * (1 - brushed(clean, index))}
									transform="translate({region.cx} {region.labelY}) scale({0.6 + 0.4 * pop})"
								>
									<circle r={LABEL_SIZE * 0.75} class="fill-primary" />
									<text
										text-anchor="middle"
										dominant-baseline="central"
										font-size={LABEL_SIZE}
										class="fill-primary-foreground font-semibold"
									>
										{index + 1}
									</text>
								</g>
							{/each}
						{/if}
					</svg>
				</div>
			</div>
		</div>
		{#if canPin.current}
			<div class="pipeline-distance" aria-hidden="true" {@attach trackScroll}></div>
		{/if}
	</div>
</section>

<style>
	.pipeline-scroll {
		--scroll-distance: calc(5 * 70svh);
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
		block-size: min(42svh, 26rem);
	}

	.readout {
		min-block-size: 8.5rem;
	}

	.alpha-mask {
		mask-type: alpha;
	}

	.scan-stop {
		stop-color: var(--primary);
	}

	@media (min-width: 48rem) {
		.pipeline-preview {
			block-size: min(100svh - 12rem, 40rem);
		}

		.readout {
			min-block-size: 10rem;
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		@keyframes swap-in {
			from {
				opacity: 0;
				translate: 0 0.375rem;
				filter: blur(4px);
			}
		}

		.swap-in {
			animation: swap-in 320ms var(--ease-out-strong) backwards;
		}
	}
</style>
