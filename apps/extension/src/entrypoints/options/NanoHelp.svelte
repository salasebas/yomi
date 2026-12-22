<script lang="ts">
	import InfoIcon from '@lucide/svelte/icons/info';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Popover from '@yomi/svelte-ui/components/popover';
</script>

<Popover.Root>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon-xs" aria-label="How to set up Gemini Nano"
				><InfoIcon /></Button
			>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content side="top" aria-label="Gemini Nano setup" collisionPadding={12}>
		<Popover.Header>
			<Popover.Title>Set up Gemini Nano</Popover.Title>
			<Popover.Description>
				It needs an up-to-date desktop Chrome with 22 GB free and an unmetered connection. Chrome
				keeps downloading it in the background when you close this page.
			</Popover.Description>
		</Popover.Header>
		<p>
			Download Chrome’s translator too: it translates one bubble at a time when Nano can’t translate
			the page.
		</p>
		<Button
			variant="outline"
			size="sm"
			href="https://developer.chrome.com/docs/ai/get-started#required_hardware"
			target="_blank"
			rel="noreferrer">Chrome requirements</Button
		>
	</Popover.Content>
</Popover.Root>
