<script lang="ts">
	import { isTargetLanguage, LANGUAGE_NAMES, TARGET_LANGUAGES } from '@yomi/engine';
	import { isTranslatorKind, TRANSLATOR_NAMES, TRANSLATORS } from '@yomi/reader/job';
	import { Label } from '@yomi/svelte-ui/components/label';
	import * as RadioGroup from '@yomi/svelte-ui/components/radio-group';
	import type { SettingsState } from '@/lib/settings-state.svelte';
	import { TRANSLATOR_DESCRIPTIONS, type TranslatorSetups } from '@/lib/translator-setups.svelte';
	import ApiTranslatorFields from './ApiTranslatorFields.svelte';
	import GlossaryCard from './GlossaryCard.svelte';
	import NanoHelp from './NanoHelp.svelte';
	import PlatformSelect from './PlatformSelect.svelte';
	import SettingRow from './SettingRow.svelte';
	import SetupControl from './SetupControl.svelte';
	import Welcome from './Welcome.svelte';

	let { settings, setups }: { settings: SettingsState; setups: TranslatorSetups } = $props();

	const current = $derived(settings.current);

	const languageOptions = TARGET_LANGUAGES.map((language) => ({
		value: language,
		label: LANGUAGE_NAMES[language],
		disabled: false
	}));

	function setTargetLanguage(value: string): void {
		if (isTargetLanguage(value)) void settings.update({ targetLanguage: value });
	}
</script>

{#if !current.onboarded}
	<Welcome {settings} />
{/if}

<div class="rounded-2xl border bg-card">
	<SettingRow title="Translate into" labelFor="yomi-target-language">
		<div class="w-40">
			<PlatformSelect
				id="yomi-target-language"
				options={languageOptions}
				disabled={setups.languageLocked}
				bind:value={() => current.targetLanguage, setTargetLanguage}
			/>
		</div>
	</SettingRow>
</div>

<section class="flex flex-col gap-3">
	<h2 id="yomi-translators" class="text-sm font-medium">Translator</h2>
	<RadioGroup.Root
		aria-labelledby="yomi-translators"
		bind:value={
			() => current.translator,
			(translator) => {
				if (isTranslatorKind(translator)) void settings.update({ translator });
			}
		}
	>
		{#snippet child({ props })}
			<div {...props} class="divide-y rounded-2xl border bg-card">
				{#each TRANSLATORS as kind (kind)}
					{@const setup = setups.of(kind)}
					{@const error = setups.error(kind)}
					<div>
						<div class="flex items-center gap-3 px-4">
							<RadioGroup.Item
								id="yomi-translator-{kind}"
								value={kind}
								disabled={setup.kind === 'unavailable' && current.translator !== kind}
								aria-describedby="yomi-translator-{kind}-about"
							/>
							<div class="flex min-w-0 flex-1 flex-col gap-1 py-3.5 text-sm">
								<div class="flex h-4 items-center gap-1">
									<Label for="yomi-translator-{kind}">{TRANSLATOR_NAMES[kind]}</Label>
									{#if kind === 'nano'}<NanoHelp />{/if}
								</div>
								<span
									id="yomi-translator-{kind}-about"
									class="text-pretty text-muted-foreground tabular-nums"
								>
									{TRANSLATOR_DESCRIPTIONS[kind]}
									{'note' in setup ? setup.note : ''}
								</span>
								{#if error}
									<span class="text-destructive">{error}</span>
								{/if}
							</div>
							<SetupControl {setup} />
						</div>
						{#if kind === 'api' && current.translator === 'api'}
							<div
								class="px-4 ps-11 pbe-4 duration-200 ease-out-strong motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1"
							>
								<ApiTranslatorFields />
							</div>
						{/if}
					</div>
				{/each}
			</div>
		{/snippet}
	</RadioGroup.Root>
</section>

<GlossaryCard {settings} />
