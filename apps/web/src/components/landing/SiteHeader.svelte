<script lang="ts">
	import { Button } from '@yomi/svelte-ui/components/button';
	import { ModeToggle } from '@yomi/svelte-ui/mode-toggle';
	import { LINKS } from '../../landing/links';
	import Wordmark from './Wordmark.svelte';

	let { current, solid = false }: { current?: 'playground'; solid?: boolean } = $props();
	let scrollY = $state(0);
	let header = $state<HTMLElement>();

	const divided = $derived.by(() => {
		if (scrollY <= 0 || !header) return false;
		const dock = document.querySelector('[data-header-dock]');
		return !dock || dock.getBoundingClientRect().top > header.getBoundingClientRect().bottom;
	});

	const sections = [
		{ href: '/#how-it-works', label: 'How it works' },
		{ href: '/#local-first', label: 'Privacy' },
		{ href: '/#models', label: 'Models' },
		{ href: '/#roadmap', label: 'Roadmap' },
		{ href: '/#faq', label: 'FAQ' }
	];
</script>

<svelte:window bind:scrollY />

<header
	bind:this={header}
	class={[
		'sticky inset-bs-0 z-30 content-grid border-be transition-name-site-header',
		solid ? 'bg-background' : 'bg-background/80 backdrop-blur-md'
	]}
	class:divided
>
	<div class="flex h-14 items-center gap-3 md:gap-6">
		<a href="/" class="rounded-lg" aria-label="Yomi home"><Wordmark /></a>
		<nav aria-label="Sections" class="flex items-center gap-1 text-muted-foreground max-md:hidden">
			{#each sections as section (section.href)}
				<Button variant="ghost" size="sm" href={section.href}>
					{section.label}
				</Button>
			{/each}
		</nav>
		<div class="ms-auto flex items-center gap-1">
			<Button
				variant={current === 'playground' ? 'secondary' : 'ghost'}
				size="sm"
				href={LINKS.playground}
				aria-current={current === 'playground' ? 'page' : undefined}>Playground</Button
			>
			<Button variant="ghost" size="sm" href={LINKS.repository} class="max-sm:hidden">Source</Button
			>
			<ModeToggle size="icon-sm" />
			<Button variant="secondary" size="sm" href="/#install">Install</Button>
		</div>
	</div>
</header>

<style>
	header {
		border-block-end-color: transparent;
	}

	header.divided {
		border-block-end-color: var(--border);
	}

	@media (prefers-reduced-motion: no-preference) {
		header {
			transition: border-block-end-color 300ms ease-in-out;
		}
	}
</style>
