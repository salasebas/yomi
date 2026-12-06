<script lang="ts">
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import * as Card from '@yomi/svelte-ui/components/card';
	import { LINKS } from '../../landing/links';
	import SectionHeading from './SectionHeading.svelte';
</script>

<section class="flex flex-col gap-8" aria-labelledby="text-removal">
	<SectionHeading id="text-removal" title="Choose how text is removed">
		Both erase the Japanese on your device before Yomi letters the translation. Switch between them
		in Yomi’s settings.
	</SectionHeading>

	<div class="grid grid-steps gap-4">
		<Card.Root>
			<Card.Header>
				<Card.Title>Standard</Card.Title>
				<Card.Action><Badge variant="secondary">Default</Badge></Card.Action>
				<Card.Description>
					Fills text on plain bubbles with the bubble’s color and redraws the rest with MI-GAN.
					Nothing extra to download.
				</Card.Description>
			</Card.Header>
			<Card.Content>
				<div class="flex flex-col gap-1">
					<p class="text-3xl font-semibold tracking-tight tabular-nums">0.7–1.3 s</p>
					<p class="text-sm text-muted-foreground">to clean a page</p>
				</div>
			</Card.Content>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title>Text mask</Card.Title>
				<Card.Action><Badge variant="outline">Experimental</Badge></Card.Action>
				<Card.Description>
					A second model finds the letters, so most bubbles get a clean fill and their outlines stay
					intact. Downloads 66 MB more.
				</Card.Description>
			</Card.Header>
			<Card.Content>
				<div class="flex flex-col gap-1">
					<p class="text-3xl font-semibold tracking-tight tabular-nums">0.1–0.4 s</p>
					<p class="text-sm text-muted-foreground">to clean a page</p>
				</div>
			</Card.Content>
		</Card.Root>
	</div>

	<p class="max-w-prose text-sm text-pretty text-muted-foreground">
		Measured on four manga pages on an Apple M5 Pro with WebGPU. A long strip takes longer with
		either method.
		<a class="underline underline-offset-4" href={LINKS.architecture}>Measurements</a>
	</p>
</section>
