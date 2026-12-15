<script lang="ts">
	import type { ReadLine, TranslatedPage } from '@yomi/engine';

	let { page, width, height }: { page: TranslatedPage; width: number; height: number } = $props();

	function placeLine({ box, text, vertical }: ReadLine) {
		const scaleX = width / page.width;
		const scaleY = height / page.height;
		const left = box.x1 * scaleX;
		const top = box.y1 * scaleY;
		const lineWidth = (box.x2 - box.x1) * scaleX;
		const lineHeight = (box.y2 - box.y1) * scaleY;
		const thickness = vertical ? lineWidth : lineHeight;
		const cell = (vertical ? lineHeight : lineWidth) / Math.max(1, [...text].length);
		const fontSize = Math.min(thickness, cell);
		return (node: HTMLElement) => {
			node.style.left = `${left}px`;
			node.style.top = `${top}px`;
			node.style.width = `${lineWidth}px`;
			node.style.height = `${lineHeight}px`;
			node.style.fontSize = `${fontSize}px`;
			node.style.lineHeight = `${thickness}px`;
			node.style.letterSpacing = `${cell - fontSize}px`;
		};
	}
</script>

{#each page.regions as region, index (index)}
	<p
		lang="ja"
		translate="no"
		dir="ltr"
		class="m-0 p-0 text-transparent select-text"
		data-yomi-source
	>
		{#each region.lines ?? [] as line, lineIndex (lineIndex)}
			<span
				class={[
					'pointer-events-auto absolute font-normal whitespace-nowrap',
					line.vertical && 'vertical'
				]}
				{@attach placeLine(line)}>{line.text}</span
			>
		{/each}
	</p>
{/each}

<style>
	.vertical {
		writing-mode: vertical-rl;
		text-orientation: upright;
	}
</style>
