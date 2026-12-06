<script lang="ts">
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import SearchXIcon from '@lucide/svelte/icons/search-x';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Empty from '@yomi/svelte-ui/components/empty';
	import * as Select from '@yomi/svelte-ui/components/select';
	import * as ToggleGroup from '@yomi/svelte-ui/components/toggle-group';
	import { onMount } from 'svelte';
	import {
		GROUPS,
		isFiltered,
		isGroup,
		isLanguage,
		isSeries,
		matches,
		NO_FILTERS,
		readFilters,
		readTags,
		writeFilters,
		type Filters,
		type Tags
	} from '../../playground/filters';
	import { LANGUAGES, SERIES, type Language, type Series } from '../../playground/samples';

	interface Figure {
		readonly element: HTMLElement;
		readonly tags: Tags;
	}

	let bar = $state<HTMLElement>();
	let scrollY = $state(0);
	const stuck = $derived.by(() => {
		if (scrollY <= 0 || !bar) return false;
		return (
			bar.getBoundingClientRect().top <= Number.parseFloat(getComputedStyle(bar).insetBlockStart)
		);
	});
	let figures = $state.raw<readonly Figure[]>([]);
	let groups = $state<string[]>([]);
	let language = $state('all');
	let series = $state('all');

	const filters: Filters = $derived({
		groups: groups.filter(isGroup),
		language: isLanguage(language) ? language : 'all',
		series: isSeries(series) ? series : 'all'
	});
	const visible = $derived(figures.filter(({ tags }) => matches(tags, filters)).length);
	const mounted = $derived(figures.length > 0);
	const seriesInLanguage = $derived(
		Object.keys(SERIES)
			.filter(isSeries)
			.filter((id) => !mounted || hasSeries(id, filters.language))
	);

	function hasSeries(id: Series, inLanguage: Language | 'all'): boolean {
		return figures.some(
			({ tags }) => tags.series === id && (inLanguage === 'all' || tags.language === inLanguage)
		);
	}

	function show(next: Filters): void {
		groups = [...next.groups];
		language = next.language;
		series = next.series;
	}

	function setLanguage(value: string): void {
		const next = isLanguage(value) ? value : 'all';
		language = next;
		if (isSeries(series) && !hasSeries(series, next)) series = 'all';
	}

	onMount(() => {
		figures = Array.from(
			document.querySelectorAll<HTMLElement>('[data-filter-item]'),
			(element) => ({
				element,
				tags: readTags(element)
			})
		);
		show(readFilters(new URLSearchParams(location.search)));
	});

	$effect(() => {
		for (const { element, tags } of figures) element.hidden = !matches(tags, filters);
		for (const section of document.querySelectorAll<HTMLElement>('[data-filter-section]')) {
			section.hidden = !section.querySelector('[data-filter-item]:not([hidden])');
		}
		const query = writeFilters(filters).toString();
		history.replaceState(history.state, '', `${location.pathname}${query ? `?${query}` : ''}`);
	});

	function change(update: () => void): void {
		update();
		const results = document.querySelector('[data-filter-results]');
		if (!bar || !results) return;
		const offset = results.getBoundingClientRect().top - bar.getBoundingClientRect().bottom;
		if (offset < 0) window.scrollBy({ top: offset });
	}
</script>

<svelte:window bind:scrollY />

<div
	bind:this={bar}
	data-header-dock
	class="filter-bar sticky inset-bs-14 z-20 full-width border-be bg-background"
	class:stuck
>
	<div class="flex flex-wrap items-center gap-x-3 gap-y-2 pbs-2 pbe-2">
		<div class="-m-1 flex min-w-0 flex-1 basis-96 overflow-fade-x p-1">
			<ToggleGroup.Root
				type="multiple"
				variant="outline"
				size="sm"
				spacing={1}
				aria-label="Groups"
				bind:value={() => groups, (value) => change(() => (groups = value))}
			>
				{#each Object.entries(GROUPS) as [id, label] (id)}
					<ToggleGroup.Item value={id}>{label}</ToggleGroup.Item>
				{/each}
			</ToggleGroup.Root>
		</div>
		<div class="flex items-center gap-2">
			<Select.Root
				type="single"
				bind:value={() => language, (value) => change(() => setLanguage(value))}
			>
				<Select.Trigger size="sm" aria-label="Language">
					{filters.language === 'all' ? 'All languages' : LANGUAGES[filters.language]}
				</Select.Trigger>
				<Select.Content>
					<Select.Group>
						<Select.Item value="all" label="All languages" />
						{#each Object.entries(LANGUAGES) as [id, label] (id)}
							<Select.Item value={id} {label} />
						{/each}
					</Select.Group>
				</Select.Content>
			</Select.Root>
			<Select.Root
				type="single"
				bind:value={() => series, (value) => change(() => (series = value))}
			>
				<Select.Trigger size="sm" aria-label="Series">
					{filters.series === 'all' ? 'All series' : SERIES[filters.series]}
				</Select.Trigger>
				<Select.Content>
					<Select.Group>
						<Select.Item value="all" label="All series" />
						{#each seriesInLanguage as id (id)}
							<Select.Item value={id} label={SERIES[id]} />
						{/each}
					</Select.Group>
				</Select.Content>
			</Select.Root>
		</div>
		<div class="ms-auto flex items-center gap-2">
			{#if mounted}
				<p class="text-sm text-muted-foreground tabular-nums" aria-live="polite">
					{visible} of {figures.length} shown
				</p>
			{/if}
			<Button
				variant="ghost"
				size="sm"
				disabled={!isFiltered(filters)}
				onclick={() => change(() => show(NO_FILTERS))}
			>
				<RotateCcwIcon data-icon="inline-start" />
				Reset
			</Button>
		</div>
	</div>
</div>

{#if mounted && visible === 0}
	<Empty.Root class="content-column border">
		<Empty.Header>
			<Empty.Media variant="icon"><SearchXIcon /></Empty.Media>
			<Empty.Title>No pages match</Empty.Title>
			<Empty.Description>Turn off a filter, or press Reset to see every page.</Empty.Description>
		</Empty.Header>
	</Empty.Root>
{/if}

<style>
	.filter-bar {
		border-block-end-color: transparent;
	}

	.filter-bar.stuck {
		border-block-end-color: var(--border);
	}

	@media (prefers-reduced-motion: no-preference) {
		.filter-bar {
			transition: border-block-end-color 300ms ease-in-out;
		}
	}
</style>
