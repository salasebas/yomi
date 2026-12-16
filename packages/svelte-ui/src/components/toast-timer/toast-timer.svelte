<script lang="ts"></script>

<svg
	aria-hidden="true"
	class="size-5"
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
>
	<circle cx="12" cy="12" r="10" class="stroke-border" />
	<circle
		class="remaining stroke-primary"
		cx="12"
		cy="12"
		r="10"
		pathLength="1"
		stroke-dasharray="1"
		transform="rotate(-90 12 12)"
	/>
	<path d="M12 6.5V12l3.5 2" stroke-linejoin="round" />
</svg>

<style>
	@media (prefers-reduced-motion: no-preference) {
		.remaining {
			animation: countdown var(--toast-duration) linear forwards;
		}

		:global([data-sonner-toast][data-expanded='true']) .remaining,
		:global([data-sonner-toaster]:active) .remaining {
			animation-play-state: paused;
		}
	}

	@keyframes countdown {
		to {
			stroke-dashoffset: 1;
		}
	}
</style>
