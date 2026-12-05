<script lang="ts">
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import { LINKS } from '../../landing/links';
	import SectionHeading from './SectionHeading.svelte';

	const downloads = [
		{
			what: 'The models',
			from: 'Hugging Face, once, the first time a step needs one. Each file is pinned to a commit and checked against its SHA-256.'
		},
		{
			what: 'Chrome’s language pack',
			from: 'Google, through Chrome itself, if you choose Chrome’s translator.'
		},
		{
			what: 'The page you translate',
			from: 'The site that hosts it, the same request your browser already made to show it.'
		}
	];

	const absences = [
		{
			title: 'No server',
			detail: 'Finding, reading, cleaning and lettering all run in your browser.'
		},
		{ title: 'No account', detail: 'Install it and read. There is nothing to sign in to.' },
		{ title: 'No analytics', detail: 'Yomi does not count pages, sites or clicks.' }
	];
</script>

<section class="flex flex-col gap-12" aria-labelledby="local-first">
	<SectionHeading
		id="local-first"
		eyebrow="Local first"
		title="The pages you read stay on your device."
	>
		A cloud translator needs the page itself. Yomi brings the models to the page instead, so the
		image and its text are read where they already are: in your browser.
	</SectionHeading>

	<div class="grid grid-steps gap-4">
		<Card.Root>
			<Card.Header>
				<Card.Title>Everything that crosses the network</Card.Title>
			</Card.Header>
			<Card.Content>
				<ul class="flex flex-col divide-y">
					{#each downloads as row (row.what)}
						<li class="flex gap-4 pbs-5 pbe-5 first:pbs-0">
							<span
								class="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"
								aria-label="Downloaded"
							>
								<ArrowDownIcon class="size-4" />
							</span>
							<span class="flex flex-col gap-1">
								<span class="font-medium">{row.what}</span>
								<span class="text-sm text-pretty text-muted-foreground">{row.from}</span>
							</span>
						</li>
					{/each}
					<li class="flex gap-4 pbs-5">
						<span
							class="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
							aria-label="Uploaded"
						>
							<ArrowUpIcon class="size-4" />
						</span>
						<span class="flex flex-col gap-1">
							<span class="font-medium">Sent from your device: nothing</span>
							<span class="text-sm text-pretty text-muted-foreground">
								Not the image, not its text, not the sites you read on.
							</span>
						</span>
					</li>
				</ul>
			</Card.Content>
		</Card.Root>

		<div class="flex flex-col gap-4">
			{#each absences as absence (absence.title)}
				<div class="flex flex-col gap-1 rounded-3xl border p-6">
					<h3 class="text-lg font-semibold tracking-tight">{absence.title}</h3>
					<p class="text-sm text-pretty text-muted-foreground">{absence.detail}</p>
				</div>
			{/each}
			<div class="flex flex-col items-start gap-3 rounded-3xl bg-muted p-6">
				<p class="text-sm text-pretty text-muted-foreground">
					Your settings, the models and your saved translations (the text and where it sits, never
					the image) stay in the extension's storage. Clear them from Yomi's settings, or remove the
					extension.
				</p>
				<Button variant="outline" size="sm" href={LINKS.privacy}>Privacy statement</Button>
			</div>
		</div>
	</div>
</section>
