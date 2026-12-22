<script lang="ts">
	import { LANGUAGE_NAMES, type TargetLanguage } from '@yomi/engine';
	import { ChromePack, percent } from '@yomi/reader';
	import type { Snippet } from 'svelte';
	import SetupStep, { type Setup } from './SetupStep.svelte';

	let {
		kind,
		target,
		busy = $bindable(),
		children
	}: {
		kind: 'nano' | 'language';
		target: TargetLanguage;
		busy: boolean;
		children: Snippet;
	} = $props();

	const pack = new ChromePack(
		() => kind,
		() => target
	);
	const language = $derived(LANGUAGE_NAMES[target]);
	const name = $derived(kind === 'nano' ? 'Gemini Nano' : language);

	async function start(): Promise<void> {
		busy = true;
		await pack.download();
		busy = pack.requested;
	}

	const setup = $derived.by((): Setup => {
		if (pack.requested) {
			const { progress } = pack;
			return {
				kind: 'running',
				name,
				percent:
					progress && progress.loaded < progress.total
						? percent(progress.loaded, progress.total)
						: undefined,
				cancel: () => pack.cancel()
			};
		}
		switch (pack.availability) {
			case undefined:
			case 'available':
				return { kind: 'ready' };
			case 'downloading':
				return {
					kind: 'needed',
					label: 'Show progress',
					note: `Chrome is downloading ${name}.`,
					start
				};
			case 'downloadable':
				return {
					kind: 'needed',
					label: `Download ${name}`,
					note:
						kind === 'nano'
							? 'Several GB, once. Then it works offline.'
							: 'Chrome needs this language pack once. Then it works offline.',
					start
				};
			case 'unavailable':
			case 'unsupported':
				return {
					kind: 'unavailable',
					note:
						kind === 'nano'
							? 'Gemini Nano is unavailable in this browser. Settings lists what it needs.'
							: pack.availability === 'unavailable'
								? `Chrome can’t translate Japanese to ${language} on this device.`
								: 'This browser has no built-in translator. Pick another one above.'
				};
		}
	});
</script>

<SetupStep {setup} error={pack.error} {children} />
