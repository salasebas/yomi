<script lang="ts">
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import * as Card from '@yomi/svelte-ui/components/card';
	import SectionHeading from './SectionHeading.svelte';
</script>

<section class="flex flex-col gap-8" aria-labelledby="translators">
	<SectionHeading id="translators" title="Choose a translator" />

	<div class="grid grid-steps gap-4">
		<Card.Root>
			<Card.Header>
				<Card.Title>Chrome’s translator</Card.Title>
				<Card.Action><Badge variant="secondary">Default</Badge></Card.Action>
				<Card.Description>
					The default translates one bubble at a time. On supported devices, choose Gemini Nano to
					read the page’s text with up to two earlier pages.
				</Card.Description>
			</Card.Header>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title>Qwen3 4B</Card.Title>
				<Card.Description>
					Uses the whole page for context. Requires WebGPU and about 3.4 GB of graphics memory.
				</Card.Description>
			</Card.Header>
		</Card.Root>

		<Card.Root>
			<Card.Header>
				<Card.Title>Your API key</Card.Title>
				<Card.Description>
					Gemini, OpenAI, OpenRouter, Ollama or LM Studio. Your provider receives the page’s text
					and series context.
				</Card.Description>
			</Card.Header>
		</Card.Root>
	</div>
</section>
