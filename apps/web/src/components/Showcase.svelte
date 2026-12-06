<script lang="ts">
	import FileTextIcon from '@lucide/svelte/icons/file-text';
	import InboxIcon from '@lucide/svelte/icons/inbox';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import ScanTextIcon from '@lucide/svelte/icons/scan-text';
	import { ModeToggle } from '@yomi/svelte-ui/mode-toggle';
	import { Badge } from '@yomi/svelte-ui/components/badge';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import { Checkbox } from '@yomi/svelte-ui/components/checkbox';
	import * as DropdownMenu from '@yomi/svelte-ui/components/dropdown-menu';
	import { Input } from '@yomi/svelte-ui/components/input';
	import { Label } from '@yomi/svelte-ui/components/label';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import * as Tabs from '@yomi/svelte-ui/components/tabs';

	const swatches = [
		{ name: 'background', class: 'bg-background text-foreground' },
		{ name: 'card', class: 'bg-card text-card-foreground' },
		{ name: 'popover', class: 'bg-popover text-popover-foreground' },
		{ name: 'primary', class: 'bg-primary text-primary-foreground' },
		{ name: 'secondary', class: 'bg-secondary text-secondary-foreground' },
		{ name: 'muted', class: 'bg-muted text-muted-foreground' },
		{ name: 'accent', class: 'bg-accent text-accent-foreground' },
		{ name: 'destructive', class: 'bg-destructive text-primary-foreground' },
		{ name: 'border', class: 'bg-border text-foreground' },
		{ name: 'input', class: 'bg-input text-foreground' },
		{ name: 'ring', class: 'bg-ring text-primary-foreground' },
		{ name: 'sidebar', class: 'bg-sidebar text-sidebar-foreground' }
	];

	const navigation = [
		{ label: 'Inbox', icon: InboxIcon },
		{ label: 'Detection', icon: ScanTextIcon },
		{ label: 'Translation', icon: LanguagesIcon },
		{ label: 'Documents', icon: FileTextIcon }
	];

	let active = $state('Translation');
</script>

<div class="mx-auto flex max-w-5xl flex-col gap-16 px-6 py-6">
	<header class="flex items-center justify-between">
		<span class="text-sm font-semibold">Yomi</span>
		<ModeToggle />
	</header>

	<section class="flex flex-col items-start gap-4 py-12">
		<Badge variant="secondary">Runs in your browser</Badge>
		<h1 class="max-w-2xl text-4xl font-semibold tracking-tight">Read manga in your language.</h1>
		<p class="max-w-xl text-muted-foreground">
			Yomi detects speech bubbles, reads Japanese, Korean and Chinese, and redraws each page
			translated. Nothing leaves your device.
		</p>
		<div class="flex gap-2">
			<Button>Add to Chrome</Button>
			<Button variant="outline">How it works</Button>
		</div>
	</section>

	<section class="flex flex-col gap-4">
		<h2 class="text-sm font-medium text-muted-foreground">Palette</h2>
		<div class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
			{#each swatches as swatch (swatch.name)}
				<div class="flex h-20 items-end rounded-lg border p-2 text-xs font-medium {swatch.class}">
					{swatch.name}
				</div>
			{/each}
		</div>
	</section>

	<section class="flex flex-col gap-4">
		<h2 class="text-sm font-medium text-muted-foreground">Components</h2>
		<div class="grid gap-4 md:grid-cols-4">
			<nav class="flex flex-col gap-0.5 rounded-xl bg-sidebar p-2">
				{#each navigation as item (item.label)}
					<Button
						variant={active === item.label ? 'secondary' : 'ghost'}
						class="justify-start"
						onclick={() => (active = item.label)}
					>
						<item.icon />
						{item.label}
					</Button>
				{/each}
			</nav>

			<Card.Root class="md:col-span-3">
				<Card.Header>
					<Card.Title>Translation settings</Card.Title>
					<Card.Description>Default, hover, focus and selected states.</Card.Description>
				</Card.Header>
				<Card.Content>
					<div class="flex flex-col gap-6">
						<div class="flex flex-wrap gap-2">
							<Button variant="secondary">Secondary</Button>
							<Button variant="outline">Outline</Button>
							<Button variant="ghost">Ghost</Button>
							<Button variant="destructive">Destructive</Button>
							<Button variant="link">Link</Button>
						</div>

						<div class="flex flex-wrap gap-2">
							<Badge>Default</Badge>
							<Badge variant="secondary">Secondary</Badge>
							<Badge variant="outline">Outline</Badge>
							<Badge variant="destructive">Destructive</Badge>
						</div>

						<div class="grid gap-2 sm:max-w-sm">
							<Label for="source">Source language</Label>
							<Input id="source" placeholder="Japanese" />
						</div>

						<div class="flex flex-wrap items-center gap-6">
							<div class="flex items-center gap-2">
								<Switch id="auto" checked />
								<Label for="auto">Translate automatically</Label>
							</div>
							<div class="flex items-center gap-2">
								<Checkbox id="sfx" />
								<Label for="sfx">Translate sound effects</Label>
							</div>
						</div>

						<div class="flex flex-wrap items-center gap-4">
							<Tabs.Root value="page">
								<Tabs.List>
									<Tabs.Trigger value="page">Page</Tabs.Trigger>
									<Tabs.Trigger value="chapter">Chapter</Tabs.Trigger>
									<Tabs.Trigger value="series">Series</Tabs.Trigger>
								</Tabs.List>
							</Tabs.Root>

							<DropdownMenu.Root>
								<DropdownMenu.Trigger>
									{#snippet child({ props })}
										<Button {...props} variant="outline">Target language</Button>
									{/snippet}
								</DropdownMenu.Trigger>
								<DropdownMenu.Content align="start">
									<DropdownMenu.Item>Spanish</DropdownMenu.Item>
									<DropdownMenu.Item>English</DropdownMenu.Item>
									<DropdownMenu.Item>Portuguese</DropdownMenu.Item>
									<DropdownMenu.Separator />
									<DropdownMenu.Item variant="destructive">Clear history</DropdownMenu.Item>
								</DropdownMenu.Content>
							</DropdownMenu.Root>
						</div>
					</div>
				</Card.Content>
			</Card.Root>
		</div>
	</section>
</div>
