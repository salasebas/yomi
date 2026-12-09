<script lang="ts">
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Table from '@yomi/svelte-ui/components/table';
	import { LINKS } from '../../landing/links';
	import SectionHeading from './SectionHeading.svelte';

	const models = [
		{
			step: 'Find text',
			name: 'Comic text detector',
			url: 'https://huggingface.co/ogkalu/comic-text-and-bubble-detector',
			size: '11 MB',
			license: 'Apache-2.0'
		},
		{
			step: 'Read',
			name: 'manga-ocr',
			url: 'https://huggingface.co/onnx-community/manga-ocr-base-ONNX',
			size: '86–117 MB',
			license: 'Apache-2.0'
		},
		{
			step: 'Clean',
			name: 'Text mask',
			url: 'https://huggingface.co/salasebas/comic-text-detector-seg-onnx',
			size: '66 MB',
			license: 'GPL-3.0'
		},
		{
			step: 'Clean',
			name: 'AOT-GAN (when needed)',
			url: 'https://huggingface.co/ogkalu/aot-inpainting',
			size: '23 MB',
			license: 'GPL-3.0'
		},
		{
			step: 'Translate',
			name: 'Qwen3 4B (optional)',
			url: 'https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC',
			size: '2.3 GB',
			license: 'Apache-2.0'
		}
	];
</script>

<section class="flex flex-col gap-8" aria-labelledby="models">
	<SectionHeading id="models" title="Model downloads">
		The first translation with Chrome downloads about 163–193 MB of Yomi models. AOT-GAN follows the
		first time a page has text over artwork.
	</SectionHeading>

	<Card.Root>
		<Card.Content>
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Step</Table.Head>
						<Table.Head>Model</Table.Head>
						<Table.Head>Download</Table.Head>
						<Table.Head>License</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each models as model (model.name)}
						<Table.Row>
							<Table.Cell><span class="text-muted-foreground">{model.step}</span></Table.Cell>
							<Table.Cell>
								<a class="font-medium underline-offset-4 hover:underline" href={model.url}
									>{model.name}</a
								>
							</Table.Cell>
							<Table.Cell><span class="tabular-nums">{model.size}</span></Table.Cell>
							<Table.Cell>{model.license}</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>

	<p class="max-w-prose text-sm text-pretty text-muted-foreground">
		Yomi pins and verifies every model download.
		<a class="underline underline-offset-4" href={LINKS.architecture}>Model details</a>
	</p>
</section>
