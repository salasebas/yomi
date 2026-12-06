<script lang="ts">
	import { LINKS } from '../../landing/links';
	import Wordmark from './Wordmark.svelte';

	const groups = [
		{
			label: 'Yomi',
			links: [
				{ label: 'Install', href: '/#install' },
				{ label: 'Playground', href: LINKS.playground },
				{ label: 'Roadmap', href: '/#roadmap' }
			]
		},
		{
			label: 'Project',
			links: [
				{ label: 'Source code', href: LINKS.repository },
				{ label: 'Issues', href: LINKS.issues },
				{ label: 'Architecture', href: LINKS.architecture }
			]
		},
		{
			label: 'Legal',
			links: [
				{ label: 'Privacy', href: LINKS.privacy },
				{ label: 'License: GPL-3.0', href: LINKS.license }
			]
		}
	];
</script>

<footer class="full-width border-bs pbs-16 pbe-12">
	<div class="flex flex-col gap-12">
		<div class="flex flex-wrap justify-between gap-12">
			<div class="flex max-w-xs flex-col gap-3">
				<Wordmark />
				<p class="text-sm text-pretty text-muted-foreground">
					Manga translated in place, in your browser. <span lang="ja">読み</span>, yomi, means
					reading.
				</p>
			</div>
			<nav aria-label="Footer" class="flex flex-wrap gap-x-16 gap-y-8">
				{#each groups as group (group.label)}
					<div class="flex flex-col gap-3">
						<h2 class="text-sm font-medium">{group.label}</h2>
						<ul class="flex flex-col gap-2">
							{#each group.links as link (link.href)}
								<li>
									<a
										class="text-sm text-muted-foreground transition-colors hover:text-foreground"
										href={link.href}>{link.label}</a
									>
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</nav>
		</div>
		<p class="text-xs text-pretty text-muted-foreground">
			The example page is Tojime no Siora, page 4, from the
			<a
				class="underline underline-offset-4"
				href="https://github.com/mantra-inc/open-mantra-dataset">OpenMantra dataset</a
			>
			by Mantra Inc. and the original authors, under
			<a class="underline underline-offset-4" href="https://creativecommons.org/licenses/by-nc/4.0/"
				>CC BY-NC 4.0</a
			>, shown as published and as translated by Yomi.
		</p>
	</div>
</footer>
