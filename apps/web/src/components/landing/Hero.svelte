<script lang="ts">
	import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { LINKS } from '../../landing/links';
	import HeroDemo from './HeroDemo.svelte';

	const facts = [
		{ term: 'Reads', detail: 'Japanese' },
		{ term: 'Writes', detail: 'English, Spanish' },
		{ term: 'Price', detail: 'Free' }
	];
</script>

<section class="relative isolate full-width pbs-12 pbe-20" aria-labelledby="hero-title">
	<div aria-hidden="true" class="pointer-events-none absolute inset-0 -z-10 screentone"></div>
	<div class="with-sidebar gap-x-16 gap-y-12">
		<div class="flex sidebar-side flex-col gap-8">
			<div class="flex flex-wrap gap-2">
				<Badge variant="outline">Chrome extension</Badge>
				<Badge variant="outline">Open source</Badge>
			</div>
			<div class="flex items-start gap-5">
				<h1 id="hero-title" class="text-display font-semibold text-balance">
					Read raw manga in your own language.
				</h1>
				<span
					aria-hidden="true"
					lang="ja"
					class="shrink-0 text-sm font-medium tracking-widest text-muted-foreground vertical-text max-sm:hidden"
					>読みます</span
				>
			</div>
			<p class="max-w-prose text-lg text-pretty text-muted-foreground">
				Yomi finds every bubble on the page, reads the Japanese, paints it out and letters the
				translation in its place. All of it runs inside your browser, so the pages you read never
				leave your device.
			</p>
			<div class="flex flex-wrap gap-3">
				<Button size="lg" href="#install">
					Get Yomi for Chrome
					<ArrowRightIcon data-icon="inline-end" />
				</Button>
				<Button size="lg" variant="outline" href={LINKS.playground}>Try the playground</Button>
			</div>
			<dl class="grid grid-cols-3 gap-4 border-bs pbs-6 text-sm">
				{#each facts as fact (fact.term)}
					<div class="flex flex-col gap-1">
						<dt class="text-muted-foreground">{fact.term}</dt>
						<dd class="font-medium">{fact.detail}</dd>
					</div>
				{/each}
			</dl>
		</div>
		<div class="sidebar-main">
			<div class="mx-auto max-w-lg">
				<HeroDemo />
			</div>
		</div>
	</div>
</section>
