<script lang="ts">
	import * as AlertDialog from '@yomi/svelte-ui/components/alert-dialog';
	import { Button } from '@yomi/svelte-ui/components/button';

	let {
		action,
		label,
		question,
		consequence,
		disabled = false,
		onconfirm
	}: {
		action: string;
		/** The action and what it is for, for screen readers. */
		label: string;
		question: string;
		consequence: string;
		disabled?: boolean;
		onconfirm: () => void;
	} = $props();

	let open = $state(false);

	function confirm(): void {
		open = false;
		onconfirm();
	}
</script>

<AlertDialog.Root bind:open>
	<AlertDialog.Trigger {disabled}>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="sm" aria-label={label}>{action}</Button>
		{/snippet}
	</AlertDialog.Trigger>
	<AlertDialog.Content size="sm">
		<AlertDialog.Header>
			<AlertDialog.Title>{question}</AlertDialog.Title>
			<AlertDialog.Description>{consequence}</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel variant="secondary">Cancel</AlertDialog.Cancel>
			<AlertDialog.Action variant="destructive" onclick={confirm}>{action}</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
