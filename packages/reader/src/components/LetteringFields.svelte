<script lang="ts">
	import { LANGUAGE_NAMES, type TargetLanguage } from '@yomi/engine';
	import * as Field from '@yomi/svelte-ui/components/field';
	import * as Select from '@yomi/svelte-ui/components/select';
	import { Slider } from '@yomi/svelte-ui/components/slider';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import * as ToggleGroup from '@yomi/svelte-ui/components/toggle-group';
	import {
		fontOf,
		fontsFor,
		isOutlineWidth,
		MIN_FONT_SIZE_RANGE,
		OUTLINE_WIDTHS,
		type FontUrl,
		type LetteringPreferences,
		type OutlineWidth
	} from '../lettering';
	import LetteringPreview from './LetteringPreview.svelte';

	let {
		lettering,
		language,
		fontUrl,
		onchange
	}: {
		lettering: LetteringPreferences;
		language: TargetLanguage;
		fontUrl: FontUrl;
		onchange: (lettering: LetteringPreferences) => void;
	} = $props();

	const OUTLINE_NAMES: Record<OutlineWidth, string> = {
		none: 'None',
		thin: 'Thin',
		medium: 'Medium',
		thick: 'Thick'
	};

	const id = $props.id();
	const fonts = $derived(fontsFor(language));
	const font = $derived(fontOf(lettering, language));

	function update(changes: Partial<LetteringPreferences>): void {
		onchange({ ...lettering, ...changes });
	}

	function setFont(value: string): void {
		const chosen = fonts.find((candidate) => candidate.id === value);
		if (chosen) update({ fonts: { ...lettering.fonts, [language]: chosen.id } });
	}

	/** A single toggle group clears its value when the pressed item is pressed again; an outline always has a width. */
	function setOutline(value: string): void {
		if (isOutlineWidth(value)) update({ outline: value });
	}

	/** bits-ui renders the slider's thumb, which is the element with the slider role. */
	function labelThumb(labelId: string) {
		return (node: HTMLElement) => {
			node.querySelector('[role="slider"]')?.setAttribute('aria-labelledby', labelId);
		};
	}
</script>

<Field.Group>
	<LetteringPreview {lettering} {language} {fontUrl} />

	<Field.Field>
		<Field.Label for="{id}-font">Font</Field.Label>
		<Select.Root type="single" bind:value={() => font.id, setFont}>
			<Select.Trigger id="{id}-font" class="w-full">{font.name}</Select.Trigger>
			<Select.Content>
				<Select.Group>
					{#each fonts as option (option.id)}
						<Select.Item value={option.id} label={option.name} />
					{/each}
				</Select.Group>
			</Select.Content>
		</Select.Root>
		<Field.Description>
			For {LANGUAGE_NAMES[language]} translations. Each language keeps its own font.
		</Field.Description>
	</Field.Field>

	<Field.Field orientation="horizontal">
		<Field.Content>
			<Field.Label for="{id}-uppercase">Capital letters</Field.Label>
			<Field.Description>
				Letter every translation in capitals, the way most English comics are lettered.
			</Field.Description>
		</Field.Content>
		<Switch
			id="{id}-uppercase"
			bind:checked={() => lettering.uppercase, (uppercase) => update({ uppercase })}
		/>
	</Field.Field>

	<Field.Field>
		<div class="flex items-center justify-between gap-4">
			<Field.Title id="{id}-size">Smallest text</Field.Title>
			<span class="text-sm text-muted-foreground tabular-nums">{lettering.minFontSize} px</span>
		</div>
		<Slider
			type="single"
			min={MIN_FONT_SIZE_RANGE.min}
			max={MIN_FONT_SIZE_RANGE.max}
			step={1}
			bind:value={() => lettering.minFontSize, (minFontSize) => update({ minFontSize })}
			{@attach labelThumb(`${id}-size`)}
		/>
		<Field.Description>
			A long translation shrinks to fit its bubble, but never below this size on screen, even if it
			then runs past the bubble.
		</Field.Description>
	</Field.Field>

	<Field.Field>
		<Field.Title id="{id}-outline">Outline</Field.Title>
		<ToggleGroup.Root
			type="single"
			variant="outline"
			aria-labelledby="{id}-outline"
			bind:value={() => lettering.outline, setOutline}
		>
			{#each OUTLINE_WIDTHS as width (width)}
				<ToggleGroup.Item value={width}>{OUTLINE_NAMES[width]}</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
		<Field.Description>
			The white edge around each letter, which keeps the text readable over artwork.
		</Field.Description>
	</Field.Field>
</Field.Group>
