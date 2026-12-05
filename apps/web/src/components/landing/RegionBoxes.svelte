<script lang="ts">
	import { DEMO } from '../../landing/demo';

	let { numbered = false, class: className = '' }: { numbered?: boolean; class?: string } =
		$props();

	const STAGGER_MS = 45;
	const LABEL_SIZE = Math.round(DEMO.width / 32);

	function delay(index: number) {
		return (node: SVGElement) => {
			node.style.animationDelay = `${index * STAGGER_MS}ms`;
		};
	}
</script>

<svg
	viewBox="0 0 {DEMO.width} {DEMO.height}"
	class="pointer-events-none size-full {className}"
	aria-hidden="true"
>
	{#each DEMO.regions as region, index (index)}
		{#each region.texts as { x1, y1, x2, y2 }, part (part)}
			<rect
				x={x1}
				y={y1}
				width={x2 - x1}
				height={y2 - y1}
				rx="6"
				class="box-in fill-primary/15 stroke-primary"
				stroke-width="2"
				vector-effect="non-scaling-stroke"
				{@attach delay(index)}
			/>
		{/each}
		{#if numbered}
			{@const { x1, y1, x2 } = region.texts[0] ?? { x1: 0, y1: 0, x2: 0 }}
			<g class="box-in" {@attach delay(index)}>
				<circle cx={(x1 + x2) / 2} cy={y1} r={LABEL_SIZE * 0.75} class="fill-primary" />
				<text
					x={(x1 + x2) / 2}
					y={y1}
					text-anchor="middle"
					dominant-baseline="central"
					font-size={LABEL_SIZE}
					class="fill-primary-foreground font-semibold"
				>
					{index + 1}
				</text>
			</g>
		{/if}
	{/each}
</svg>
