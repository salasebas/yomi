<script lang="ts">
	import BringToFrontIcon from '@lucide/svelte/icons/bring-to-front';
	import CheckIcon from '@lucide/svelte/icons/check';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import PipetteIcon from '@lucide/svelte/icons/pipette';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import SendToBackIcon from '@lucide/svelte/icons/send-to-back';
	import TextCursorInputIcon from '@lucide/svelte/icons/text-cursor-input';
	import TrashIcon from '@lucide/svelte/icons/trash';
	import XIcon from '@lucide/svelte/icons/x';
	import type { HexColor, Lettering } from '@yomi/engine';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Field from '@yomi/svelte-ui/components/field';
	import { Input } from '@yomi/svelte-ui/components/input';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import { Textarea } from '@yomi/svelte-ui/components/textarea';
	import { messageOf } from '../error-message';
	import { canSampleColor, sampleColor } from '../eye-dropper';
	import IconButton from './IconButton.svelte';
	import type { Bubble, TranslatedImage } from '../translated-image.svelte';

	const COPIED_MS = 1500;

	let {
		translation,
		bubble,
		onTranslateAgain,
		onEditText,
		onRemoved,
		onClose
	}: {
		translation: TranslatedImage;
		bubble: Bubble;
		onTranslateAgain: () => void;
		onEditText: () => void;
		onRemoved: () => void;
		onClose: () => void;
	} = $props();

	let copied = $state<'source' | 'translation'>();
	let copyError: string | undefined;
	const retranslating = $derived(
		translation.pending?.kind === 'translate-bubble' && translation.pending.bubbleId === bubble.id
	);
	const id = $derived(`yomi-bubble-${bubble.id}`);
	const colors: { key: 'ink' | 'outline'; label: string }[] = [
		{ key: 'ink', label: 'Text color' },
		{ key: 'outline', label: 'Outline color' }
	];

	async function copy(which: 'source' | 'translation'): Promise<void> {
		try {
			await navigator.clipboard.writeText(bubble.region[which]);
		} catch (error) {
			copyError = `Could not copy the text: ${messageOf(error)}`;
			translation.error = copyError;
			return;
		}
		if (translation.error === copyError) translation.error = undefined;
		copied = which;
		setTimeout(() => {
			if (copied === which) copied = undefined;
		}, COPIED_MS);
	}

	function restyle(change: Partial<Lettering>): void {
		translation.restyle(bubble, change);
	}

	async function sample(apply: (color: HexColor) => void): Promise<void> {
		try {
			const color = await sampleColor();
			if (color) apply(color);
		} catch (error) {
			translation.error = `Could not sample a color: ${messageOf(error)}`;
		}
	}

	function setColor(key: 'ink' | 'outline', color: HexColor): void {
		restyle(key === 'ink' ? { ink: color } : { outline: color });
	}

	function setBackground(on: boolean): void {
		bubble.lastBackground = bubble.lettering.background ?? bubble.lastBackground;
		restyle({ background: on ? bubble.lastBackground : null });
	}

	function setBackgroundColor(color: HexColor): void {
		bubble.lastBackground = color;
		restyle({ background: color });
	}

	function remove(): void {
		translation.remove(bubble);
		onRemoved();
	}
</script>

<div
	class="pointer-events-auto flex min-h-0 w-full flex-col gap-4 overflow-y-auto rounded-3xl border bg-popover p-4 text-popover-foreground shadow-md"
	role="group"
	aria-label="Selected bubble"
	data-yomi-bubble-panel
>
	<div class="flex flex-wrap gap-1">
		<IconButton label="Edit text" hint="Edit the translation" onclick={onEditText}>
			<TextCursorInputIcon />
		</IconButton>
		<IconButton
			label="Translate bubble again"
			disabled={translation.pending !== undefined}
			onclick={(event) => event.isTrusted && onTranslateAgain()}
		>
			{#if retranslating}
				<Spinner />
			{:else}
				<RotateCwIcon />
			{/if}
		</IconButton>
		<IconButton
			label="Bring to front"
			hint="Bring in front of the other bubbles"
			onclick={() => translation.reorder(bubble, 'front')}
		>
			<BringToFrontIcon />
		</IconButton>
		<IconButton
			label="Send to back"
			hint="Send behind the other bubbles"
			onclick={() => translation.reorder(bubble, 'back')}
		>
			<SendToBackIcon />
		</IconButton>
		<IconButton
			variant="destructive"
			label="Remove bubble"
			hint="Remove the bubble and show the original art"
			onclick={remove}
		>
			<TrashIcon />
		</IconButton>
		<div class="ms-auto">
			<IconButton variant="ghost" label="Close" onclick={onClose}>
				<XIcon />
			</IconButton>
		</div>
	</div>

	<Field.Group>
		<Field.Field>
			<Field.Label for="{id}-source">Original text</Field.Label>
			<Textarea
				id="{id}-source"
				lang="ja"
				value={bubble.region.source}
				oninput={(event: Event & { currentTarget: HTMLTextAreaElement }) =>
					translation.update(bubble, { source: event.currentTarget.value })}
			/>
			<Field.Description>Fix a misread, then translate the bubble again.</Field.Description>
		</Field.Field>

		<div class="flex flex-wrap gap-1">
			<Button size="sm" variant="secondary" onclick={() => copy('source')}>
				{#if copied === 'source'}<CheckIcon />{:else}<CopyIcon />{/if}
				Copy original
			</Button>
			<Button size="sm" variant="secondary" onclick={() => copy('translation')}>
				{#if copied === 'translation'}<CheckIcon />{:else}<CopyIcon />{/if}
				Copy translation
			</Button>
		</div>

		<Field.Separator />

		{#each colors as color (color.key)}
			<Field.Field orientation="horizontal">
				<Field.Label for="{id}-{color.key}">{color.label}</Field.Label>
				<Input
					id="{id}-{color.key}"
					type="color"
					class="w-16"
					value={bubble.lettering[color.key]}
					oninput={(event: Event & { currentTarget: HTMLInputElement }) =>
						setColor(color.key, event.currentTarget.value)}
				/>
				{#if canSampleColor()}
					<IconButton
						variant="ghost"
						label="Sample {color.label.toLowerCase()} from the page"
						hint="Pick a color from the screen"
						onclick={() => sample((value) => setColor(color.key, value))}
					>
						<PipetteIcon />
					</IconButton>
				{/if}
			</Field.Field>
		{/each}

		<Field.Field orientation="horizontal">
			<Switch
				id="{id}-background-on"
				checked={bubble.lettering.background !== null}
				onCheckedChange={setBackground}
			/>
			<Field.Label for="{id}-background-on">Background</Field.Label>
			<Input
				id="{id}-background"
				type="color"
				class="w-16"
				aria-label="Background color"
				disabled={bubble.lettering.background === null}
				value={bubble.lettering.background ?? bubble.lastBackground}
				oninput={(event: Event & { currentTarget: HTMLInputElement }) =>
					setBackgroundColor(event.currentTarget.value)}
			/>
			{#if canSampleColor()}
				<IconButton
					variant="ghost"
					label="Sample background color from the page"
					hint="Pick a color from the screen"
					onclick={() => sample(setBackgroundColor)}
				>
					<PipetteIcon />
				</IconButton>
			{/if}
		</Field.Field>
	</Field.Group>
</div>
