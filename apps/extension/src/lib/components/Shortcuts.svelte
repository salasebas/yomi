<script lang="ts">
	import KeyboardIcon from '@lucide/svelte/icons/keyboard';
	import { COMMAND_SHORTCUTS, ShortcutList } from '@yomi/reader';
	import { Button } from '@yomi/svelte-ui/components/button';

	const shortcuts = browser.commands.getAll().then((commands) =>
		COMMAND_SHORTCUTS.map(({ command, description }) => ({
			description,
			keys: commands.find(({ name }) => name === command)?.shortcut || undefined
		}))
	);
</script>

<div class="flex flex-col gap-3">
	{#await shortcuts then list}
		<ShortcutList shortcuts={list} />
	{/await}
	<Button
		class="self-start"
		size="sm"
		variant="outline"
		onclick={() => browser.tabs.create({ url: 'chrome://extensions/shortcuts' })}
	>
		<KeyboardIcon />
		Change shortcuts
	</Button>
</div>
