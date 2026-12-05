<script lang="ts">
	import { mode, setMode } from 'mode-watcher';
	import { flushSync } from 'svelte';
	import { Button, type ButtonSize } from '#lib/components/ui/button/index.js';

	let { size = 'icon' }: { size?: ButtonSize } = $props();

	const id = $props.id();
	let button = $state<HTMLElement | null>(null);

	const dark = $derived(mode.current === 'dark');

	function toggle(): void {
		const next = dark ? 'light' : 'dark';
		const change = () => flushSync(() => setMode(next));
		const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!button || reducedMotion || !('startViewTransition' in document)) {
			change();
			return;
		}
		const { left, top, width, height } = button.getBoundingClientRect();
		const x = left + width / 2;
		const y = top + height / 2;
		const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
		const root = document.documentElement;
		root.dataset.themeTransition = '';
		const transition = document.startViewTransition(change);
		void transition.finished.finally(() => delete root.dataset.themeTransition);
		void transition.ready.then(() =>
			root.animate(
				{ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
				{
					duration: 560,
					easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
					pseudoElement: '::view-transition-new(root)'
				}
			)
		);
	}
</script>

<Button
	bind:ref={button}
	variant="ghost"
	{size}
	aria-label="Dark mode"
	aria-pressed={dark}
	onclick={toggle}
>
	<svg
		class="icon"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<defs>
			<mask id="{id}-outside-eclipse">
				<path
					class="eclipse"
					fill="currentColor"
					fill-rule="evenodd"
					stroke="none"
					d="M-100-100h224v224h-224zM10.1 7.5a6.4 6.4 0 1 0 12.8 0a6.4 6.4 0 1 0-12.8 0z"
				/>
			</mask>
			<clipPath id="{id}-inside-disc">
				<circle class="disc" cx="12" cy="12" r="4.45" />
			</clipPath>
		</defs>
		<g mask="url(#{id}-outside-eclipse)">
			<circle class="disc" cx="12" cy="12" r="4" />
		</g>
		<g clip-path="url(#{id}-inside-disc)">
			<circle class="eclipse" cx="16.5" cy="7.5" r="6.4" />
		</g>
		<g class="rays">
			<path d="M12 2v2" />
			<path d="M12 20v2" />
			<path d="m4.93 4.93 1.41 1.41" />
			<path d="m17.66 17.66 1.41 1.41" />
			<path d="M2 12h2" />
			<path d="M20 12h2" />
			<path d="m6.34 17.66-1.41 1.41" />
			<path d="m19.07 4.93-1.41 1.41" />
		</g>
		<path class="sparkle" d="M19 3v4M21 5h-4" />
	</svg>
</Button>

<style>
	mask {
		mask-type: alpha;
	}
	.disc {
		transform-origin: 12px 12px;
	}
	.rays {
		transform-origin: 12px 12px;
	}
	.sparkle {
		transform-origin: 19px 5px;
		transform: scale(0) rotate(-90deg);
		opacity: 0;
	}
	.eclipse {
		transform: translate(7px, -7px);
	}
	:global(.dark) .disc {
		transform: scale(2.25);
		stroke-width: 0.89;
	}
	:global(.dark) .eclipse {
		transform: none;
	}
	:global(.dark) .rays {
		transform: rotate(-60deg) scale(0.4);
		opacity: 0;
	}
	:global(.dark) .sparkle {
		transform: none;
		opacity: 1;
	}

	/* mode-watcher sets `* { transition: none !important }` while it switches the mode. */
	@media (prefers-reduced-motion: no-preference) {
		.disc {
			transition:
				transform 575ms var(--ease-spring) 60ms,
				stroke-width 575ms var(--ease-spring) 60ms !important;
		}
		.eclipse {
			transition: transform 400ms var(--ease-out-strong) !important;
		}
		.rays {
			transition:
				transform 575ms var(--ease-spring) 180ms,
				opacity 200ms var(--ease-out-strong) 180ms !important;
		}
		.sparkle {
			transition:
				transform 150ms var(--ease-out-strong),
				opacity 150ms var(--ease-out-strong) !important;
		}
		:global(.dark) .disc {
			transition:
				transform 575ms var(--ease-spring) 40ms,
				stroke-width 575ms var(--ease-spring) 40ms !important;
		}
		:global(.dark) .eclipse {
			transition: transform 575ms var(--ease-spring) 100ms !important;
		}
		:global(.dark) .rays {
			transition:
				transform 250ms var(--ease-out-strong),
				opacity 200ms var(--ease-out-strong) !important;
		}
		:global(.dark) .sparkle {
			transition:
				transform 575ms var(--ease-spring) 260ms,
				opacity 200ms var(--ease-out-strong) 260ms !important;
		}
	}

	:global(html[data-theme-transition]::view-transition-old(root)),
	:global(html[data-theme-transition]::view-transition-new(root)) {
		animation: none;
		mix-blend-mode: normal;
	}
</style>
