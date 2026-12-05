<script lang="ts">
	import ChevronsLeftRightIcon from '@lucide/svelte/icons/chevrons-left-right';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import { Button } from '@yomi/svelte-ui/components/button';
	import { Slider } from '@yomi/svelte-ui/components/slider';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import * as Tabs from '@yomi/svelte-ui/components/tabs';
	import { DEMO, DEMO_LANGUAGES, type DemoLanguage } from '../../landing/demo';
	import RegionBoxes from './RegionBoxes.svelte';

	type Stage = 'detect' | 'read' | 'translate';
	type Phase = { kind: 'idle' } | { kind: 'working'; stage: Stage } | { kind: 'done' };

	/** The extension's own progress labels, from `apps/extension/src/entrypoints/content/labels.ts`. */
	const STAGE_LABELS: Record<Stage, string> = {
		detect: 'Finding text',
		read: 'Reading',
		translate: 'Translating'
	};

	/** How long the replay shows each stage. The real run took `DEMO.seconds`. */
	const STAGE_MS: Record<Stage, number> = { detect: 700, read: 1500, translate: 1100 };

	let phase = $state<Phase>({ kind: 'idle' });
	let language = $state<DemoLanguage>('en');
	let split = $state(100);
	let dragging = $state(false);
	let run = 0;

	function wait(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	async function translate() {
		const id = ++run;
		split = 100;
		for (const stage of ['detect', 'read', 'translate'] as const) {
			phase = { kind: 'working', stage };
			await wait(STAGE_MS[stage]);
			if (id !== run) return;
		}
		phase = { kind: 'done' };
	}

	function setSplit(node: HTMLElement) {
		node.style.setProperty('--split', `${split}%`);
	}

	function splitFromPointer(event: PointerEvent, frame: HTMLElement) {
		const { left, width } = frame.getBoundingClientRect();
		split = Math.round(Math.min(100, Math.max(0, ((event.clientX - left) / width) * 100)));
	}

	function startDrag(event: PointerEvent) {
		if (phase.kind !== 'done' || event.button !== 0) return;
		const frame = event.currentTarget as HTMLElement;
		if ((event.target as HTMLElement).closest('a, [role="button"], [data-slot="button"]')) return;
		frame.setPointerCapture(event.pointerId);
		dragging = true;
		splitFromPointer(event, frame);
	}

	function drag(event: PointerEvent) {
		if (dragging) splitFromPointer(event, event.currentTarget as HTMLElement);
	}

	function endDrag() {
		dragging = false;
	}
</script>

<figure class="flex flex-col gap-4">
	<div
		class="relative isolate grid touch-pan-y grid-cols-1 overflow-clip rounded-2xl border bg-card shadow-2xl shadow-foreground/10 select-none"
		data-compare
		data-dragging={dragging ? '' : undefined}
		onpointerdown={startDrag}
		onpointermove={drag}
		onpointerup={endDrag}
		onpointercancel={endDrag}
		role="presentation"
		{@attach setSplit}
	>
		<img
			src={DEMO.original}
			width={DEMO.width}
			height={DEMO.height}
			alt="{DEMO.title}, the original Japanese page"
			class="col-start-1 row-start-1 h-auto w-full"
			draggable="false"
			fetchpriority="high"
		/>

		{#each Object.keys(DEMO_LANGUAGES) as DemoLanguage[] as code (code)}
			<img
				src={DEMO.translated[code]}
				width={DEMO.width}
				height={DEMO.height}
				alt="{DEMO.title}, translated into {DEMO_LANGUAGES[code]} by Yomi"
				class="col-start-1 row-start-1 h-auto w-full transition-opacity duration-300 compare-reveal"
				class:opacity-0={phase.kind !== 'done' || language !== code}
				aria-hidden={phase.kind !== 'done' || language !== code}
				draggable="false"
				loading="lazy"
			/>
		{/each}

		{#if phase.kind === 'working'}
			<RegionBoxes numbered={phase.stage !== 'detect'} class="col-start-1 row-start-1" />
		{/if}

		{#if phase.kind === 'done'}
			<div
				aria-hidden="true"
				class="pointer-events-none absolute inset-y-0 compare-divider w-px -translate-x-1/2 bg-primary"
				class:opacity-0={split === 0 || split === 100}
			>
				<span
					class="absolute inset-s-1/2 inset-bs-1/2 grid size-8 -translate-1/2 place-items-center rounded-full border bg-popover text-muted-foreground shadow-md"
				>
					<ChevronsLeftRightIcon class="size-4" />
				</span>
			</div>
		{/if}

		<div class="absolute inset-e-3 inset-bs-3 flex gap-1">
			{#if phase.kind === 'idle'}
				<Button size="sm" class="shadow-md" onclick={translate}>
					<LanguagesIcon />
					Translate
				</Button>
			{:else if phase.kind === 'working'}
				<Button size="sm" variant="secondary" class="shadow-md" disabled>
					<Spinner />
					{STAGE_LABELS[phase.stage]}
				</Button>
			{:else}
				<Button
					size="sm"
					variant="secondary"
					class="shadow-md"
					aria-pressed={split === 0}
					onclick={() => (split = split === 0 ? 100 : 0)}
				>
					{#if split === 0}
						<EyeIcon />
						Translation
					{:else}
						<EyeOffIcon />
						Original
					{/if}
				</Button>
				<Button
					size="icon-sm"
					variant="secondary"
					class="shadow-md"
					aria-label="Translate again"
					onclick={translate}
				>
					<RotateCwIcon />
				</Button>
			{/if}
		</div>
	</div>

	<figcaption class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
		<Tabs.Root bind:value={language}>
			<Tabs.List aria-label="Translation language">
				{#each Object.entries(DEMO_LANGUAGES) as [code, name] (code)}
					<Tabs.Trigger value={code}>{name}</Tabs.Trigger>
				{/each}
			</Tabs.List>
		</Tabs.Root>
		{#if phase.kind === 'done'}
			<Slider
				type="single"
				bind:value={split}
				max={100}
				step={1}
				aria-label="Compare with the original"
				class="max-w-48 flex-1"
			/>
		{:else}
			<p class="text-sm text-muted-foreground">Press Translate on the page.</p>
		{/if}
	</figcaption>
	<p class="text-xs text-pretty text-muted-foreground">
		A replay of a real run: Yomi's engine translated this page in {DEMO.seconds[language].toFixed(
			0
		)} seconds with Qwen3 4B, on a laptop, and the page never left it. {DEMO.title} by
		<a class="underline underline-offset-4" href={DEMO.credit.source}>{DEMO.credit.by}</a>,
		<a class="underline underline-offset-4" href={DEMO.credit.licenseUrl}>{DEMO.credit.license}</a>.
	</p>
</figure>
