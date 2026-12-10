<script lang="ts">
	import BookOpenIcon from '@lucide/svelte/icons/book-open';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import FileUpIcon from '@lucide/svelte/icons/file-up';
	import FolderUpIcon from '@lucide/svelte/icons/folder-up';
	import * as Alert from '@yomi/svelte-ui/components/alert';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Empty from '@yomi/svelte-ui/components/empty';
	import { Input } from '@yomi/svelte-ui/components/input';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { ModeToggle } from '@yomi/svelte-ui/mode-toggle';
	import { ModeWatcher } from 'mode-watcher';
	import type { OffscreenConnection } from '@/lib/offscreen-connection';
	import { loadReadingPosition } from '@/lib/reading-positions';
	import type { SettingsState } from '@/lib/settings-state.svelte';
	import { openFolder } from '@/lib/volume/folder';
	import { openFile } from '@/lib/volume/open-file';
	import { VolumeError, volumePageUrl, type Volume } from '@/lib/volume/volume';
	import VolumeReader from './VolumeReader.svelte';
	import { VolumeView } from './volume-view.svelte';

	let { settings, connection }: { settings: SettingsState; connection: OffscreenConnection } =
		$props();

	let view = $state.raw<VolumeView>();
	let opening = $state<'file' | 'folder'>();
	let error = $state<string>();
	let fileInput = $state<HTMLInputElement | null>(null);
	let folderInput = $state<HTMLInputElement | null>(null);

	async function open(kind: 'file' | 'folder', read: () => Volume | Promise<Volume>) {
		opening = kind;
		error = undefined;
		try {
			const volume = await read();
			view = new VolumeView({
				volume,
				start: (await loadReadingPosition(volume.id)) ?? 0,
				pageUrl: await volumePageUrl(volume.id)
			});
		} catch (cause) {
			error = cause instanceof VolumeError ? cause.message : `Could not open it: ${String(cause)}`;
		} finally {
			opening = undefined;
		}
	}

	function onFile(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = '';
		if (file) void open('file', () => openFile(file));
	}

	function onFolder(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		if (files.length > 0) void open('folder', () => openFolder(files));
	}

	function close() {
		view?.close();
		view = undefined;
	}
</script>

<ModeWatcher synchronousModeChanges />

<svelte:head>
	<title>{view ? `${view.volume.name} — Yomi` : 'Read a manga file — Yomi'}</title>
</svelte:head>

<Input
	bind:ref={fileInput}
	class="sr-only"
	type="file"
	accept=".zip,.cbz,.pdf,application/zip,application/pdf"
	tabindex={-1}
	aria-hidden="true"
	onchange={onFile}
/>
<Input
	bind:ref={folderInput}
	class="sr-only"
	type="file"
	webkitdirectory
	tabindex={-1}
	aria-hidden="true"
	onchange={onFolder}
/>

{#if view}
	{#key view}
		<VolumeReader {view} {settings} {connection} onclose={close} />
	{/key}
{:else}
	<main class="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10">
		<header class="flex items-start justify-between gap-4">
			<h1 class="text-2xl font-semibold tracking-tight">Yomi</h1>
			<ModeToggle animateExternalChanges />
		</header>
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon">
					<BookOpenIcon />
				</Empty.Media>
				<Empty.Title>Read a manga file</Empty.Title>
				<Empty.Description>
					Open a folder of images, a ZIP or CBZ archive, or a PDF. Yomi reads and translates it on
					this device and never uploads it.
				</Empty.Description>
			</Empty.Header>
			<Empty.Content>
				<div class="flex flex-wrap justify-center gap-2">
					<Button disabled={opening !== undefined} onclick={() => fileInput?.click()}>
						{#if opening === 'file'}<Spinner />{:else}<FileUpIcon />{/if}
						Open file
					</Button>
					<Button
						variant="secondary"
						disabled={opening !== undefined}
						onclick={() => folderInput?.click()}
					>
						{#if opening === 'folder'}<Spinner />{:else}<FolderUpIcon />{/if}
						Open folder
					</Button>
				</div>
				{#if error}
					<Alert.Root variant="destructive" class="text-start">
						<CircleAlertIcon />
						<Alert.Title>Could not open it</Alert.Title>
						<Alert.Description>{error}</Alert.Description>
					</Alert.Root>
				{/if}
			</Empty.Content>
		</Empty.Root>
	</main>
{/if}
