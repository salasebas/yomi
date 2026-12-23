<script lang="ts" module>
	import HardDriveIcon from '@lucide/svelte/icons/hard-drive';
	import HistoryIcon from '@lucide/svelte/icons/history';
	import KeyboardIcon from '@lucide/svelte/icons/keyboard';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import MousePointerIcon from '@lucide/svelte/icons/mouse-pointer-2';
	import TypeIcon from '@lucide/svelte/icons/type';

	export const SECTIONS = [
		{ id: 'translation', name: 'Translation', icon: LanguagesIcon },
		{ id: 'page', name: 'On the page', icon: MousePointerIcon },
		{ id: 'lettering', name: 'Lettering', icon: TypeIcon },
		{ id: 'shortcuts', name: 'Shortcuts', icon: KeyboardIcon },
		{ id: 'history', name: 'History', icon: HistoryIcon },
		{ id: 'storage', name: 'Storage', icon: HardDriveIcon }
	] as const;

	export type SectionId = (typeof SECTIONS)[number]['id'];
</script>

<script lang="ts">
	import * as Sidebar from '@yomi/svelte-ui/components/sidebar';
	import { ModeToggle } from '@yomi/svelte-ui/mode-toggle';

	let {
		current,
		details
	}: {
		current: SectionId;
		details: Partial<Record<SectionId, string>>;
	} = $props();

	const sidebar = Sidebar.useSidebar();
</script>

<Sidebar.Root aria-label="Settings">
	<Sidebar.Header>
		<div class="flex items-center justify-between ps-3">
			<span class="text-base font-semibold tracking-tight">Yomi</span>
			<ModeToggle size="icon-sm" animateExternalChanges />
		</div>
	</Sidebar.Header>
	<Sidebar.Content>
		<Sidebar.Group>
			<nav aria-label="Settings">
				<Sidebar.Menu>
					{#each SECTIONS as section (section.id)}
						<Sidebar.MenuItem>
							<Sidebar.MenuButton isActive={section.id === current}>
								{#snippet child({ props })}
									<a
										{...props}
										href="#{section.id}"
										aria-current={section.id === current ? 'page' : undefined}
										onclick={() => sidebar.setOpenMobile(false)}
									>
										<section.icon />
										<span>{section.name}</span>
										{#if details[section.id]}
											<span class="ms-auto text-muted-foreground tabular-nums"
												>{details[section.id]}</span
											>
										{/if}
									</a>
								{/snippet}
							</Sidebar.MenuButton>
						</Sidebar.MenuItem>
					{/each}
				</Sidebar.Menu>
			</nav>
		</Sidebar.Group>
	</Sidebar.Content>
	<Sidebar.Footer>
		<p class="px-3 pbe-2 text-sm text-pretty text-muted-foreground">
			Images never leave your device.
		</p>
	</Sidebar.Footer>
</Sidebar.Root>
