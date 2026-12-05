<script lang="ts">
	import CheckIcon from '@lucide/svelte/icons/check';
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import * as Card from '@yomi/svelte-ui/components/card';
	import { issue } from '../../landing/links';
	import SectionHeading from './SectionHeading.svelte';

	const translators = [
		{
			name: 'Chrome’s translator',
			badge: 'Default',
			summary:
				'The translator built into Chrome, on your device. Nothing extra to download from Yomi: Chrome fetches its own Japanese language pack.',
			needs: ['Chrome on a desktop', 'A one-time language pack, downloaded by Chrome'],
			tradeoff: 'Translates each bubble on its own, without the rest of the page.'
		},
		{
			name: 'Qwen3 4B, on your GPU',
			badge: 'Better context',
			summary:
				'An open model that runs in your browser through WebGPU. It reads the whole page at once, with a running summary and glossary of the series.',
			needs: ['WebGPU', 'A 2.3 GB download, once', 'About 3.4 GB of graphics memory'],
			tradeoff: 'A page takes 12 to 31 seconds on an Apple Silicon laptop.'
		}
	];
</script>

<section class="flex flex-col gap-12" aria-labelledby="translators">
	<SectionHeading
		id="translators"
		eyebrow="Translators"
		title="Two translators, both on your device."
	>
		Pick one in Yomi's popup and switch whenever you like. Finding, reading and cleaning the page
		are the same with either.
	</SectionHeading>

	<div class="grid grid-steps gap-4">
		{#each translators as translator (translator.name)}
			<Card.Root>
				<Card.Header>
					<Card.Title class="text-lg">{translator.name}</Card.Title>
					<Card.Action><Badge variant="secondary">{translator.badge}</Badge></Card.Action>
					<Card.Description class="text-pretty">{translator.summary}</Card.Description>
				</Card.Header>
				<Card.Content class="flex flex-col gap-4">
					<ul class="flex flex-col gap-2 text-sm">
						{#each translator.needs as need (need)}
							<li class="flex items-start gap-2">
								<CheckIcon class="mbs-0.5 size-4 shrink-0 text-primary" />
								{need}
							</li>
						{/each}
					</ul>
				</Card.Content>
				<Card.Footer class="mbs-auto">
					<p class="text-sm text-pretty text-muted-foreground">{translator.tradeoff}</p>
				</Card.Footer>
			</Card.Root>
		{/each}

		<Card.Root class="border border-dashed bg-transparent shadow-none ring-0">
			<Card.Header>
				<Card.Title class="text-lg">Your own API key</Card.Title>
				<Card.Action><Badge variant="outline">Coming next</Badge></Card.Action>
				<Card.Description class="text-pretty">
					Gemini or any OpenAI-compatible endpoint, including Ollama and LM Studio on your own
					machine. Only the bubble text is sent, to the provider you set up, never the image.
				</Card.Description>
			</Card.Header>
			<Card.Footer class="mbs-auto">
				<a class="text-sm text-primary underline-offset-4 hover:underline" href={issue(6)}>
					Follow issue #6
				</a>
			</Card.Footer>
		</Card.Root>
	</div>
</section>
