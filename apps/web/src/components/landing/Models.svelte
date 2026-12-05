<script lang="ts">
	import * as Card from '@yomi/svelte-ui/components/card';
	import * as Table from '@yomi/svelte-ui/components/table';
	import { LINKS } from '../../landing/links';
	import SectionHeading from './SectionHeading.svelte';

	const models = [
		{
			step: 'Find text',
			name: 'comic-text-and-bubble-detector',
			url: 'https://huggingface.co/ogkalu/comic-text-and-bubble-detector',
			size: '11 MB',
			license: 'Apache-2.0',
			runsOn: 'WASM, where it is faster'
		},
		{
			step: 'Read',
			name: 'manga-ocr',
			url: 'https://huggingface.co/onnx-community/manga-ocr-base-ONNX',
			size: '79 MB, or 117 MB without WebGPU',
			license: 'Apache-2.0',
			runsOn: 'WebGPU, or WASM'
		},
		{
			step: 'Clean',
			name: 'MI-GAN',
			url: 'https://huggingface.co/andraniksargsyan/migan',
			size: '27 MB',
			license: 'MIT',
			runsOn: 'WebGPU, or WASM'
		},
		{
			step: 'Translate',
			name: 'Qwen3 4B, if you choose it',
			url: 'https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC',
			size: '2.3 GB',
			license: 'Apache-2.0',
			runsOn: 'WebGPU only'
		}
	];
</script>

<section class="flex flex-col gap-12" aria-labelledby="models">
	<SectionHeading id="models" eyebrow="Models" title="Open models, pinned and checked.">
		Each model downloads from Hugging Face the first time a step needs it, pinned to one commit and
		checked against its SHA-256 before it runs. Everything else, including ONNX Runtime and the
		model code, ships inside the extension.
	</SectionHeading>

	<Card.Root>
		<Card.Content class="overflow-fade-x">
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>Step</Table.Head>
						<Table.Head>Model</Table.Head>
						<Table.Head>Download</Table.Head>
						<Table.Head>License</Table.Head>
						<Table.Head>Runs on</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each models as model (model.name)}
						<Table.Row>
							<Table.Cell class="text-muted-foreground">{model.step}</Table.Cell>
							<Table.Cell class="font-medium">
								<a class="underline-offset-4 hover:underline" href={model.url}>{model.name}</a>
							</Table.Cell>
							<Table.Cell class="tabular-nums">{model.size}</Table.Cell>
							<Table.Cell>{model.license}</Table.Cell>
							<Table.Cell class="text-muted-foreground">{model.runsOn}</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>

	<p class="max-w-prose text-sm text-pretty text-muted-foreground">
		Without the local model, the first translation downloads about 117 to 155 MB in total. Each
		model runs on the backend measured fastest for it; the measurements are in the
		<a class="underline underline-offset-4" href={LINKS.architecture}>architecture notes</a>.
	</p>
</section>
