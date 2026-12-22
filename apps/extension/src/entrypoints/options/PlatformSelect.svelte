<script lang="ts" module>
	export interface SelectOption {
		readonly value: string;
		readonly label: string;
		readonly disabled: boolean;
	}

	const NATIVE = navigator.platform.startsWith('Mac');
</script>

<script lang="ts">
	import * as NativeSelect from '@yomi/svelte-ui/components/native-select';
	import * as Select from '@yomi/svelte-ui/components/select';

	let {
		id,
		value = $bindable(),
		options,
		disabled = false
	}: { id: string; value: string; options: readonly SelectOption[]; disabled?: boolean } = $props();

	const selected = $derived(options.find((option) => option.value === value));
</script>

{#if NATIVE}
	<NativeSelect.Root {id} class="w-full" {disabled} bind:value>
		{#each options as option (option.value)}
			<NativeSelect.Option value={option.value} disabled={option.disabled}>
				{option.label}
			</NativeSelect.Option>
		{/each}
	</NativeSelect.Root>
{:else}
	<Select.Root type="single" {disabled} bind:value>
		<Select.Trigger {id} class="w-full">{selected?.label}</Select.Trigger>
		<Select.Content>
			<Select.Group>
				{#each options as option (option.value)}
					<Select.Item value={option.value} label={option.label} disabled={option.disabled} />
				{/each}
			</Select.Group>
		</Select.Content>
	</Select.Root>
{/if}
