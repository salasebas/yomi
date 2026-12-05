<script lang="ts">
	import DownloadIcon from '@lucide/svelte/icons/download';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Card from '@yomi/svelte-ui/components/card';
	import { Kbd } from '@yomi/svelte-ui/components/kbd';
	import { LINKS, issue } from '../../landing/links';
</script>

<section aria-labelledby="install" class="full-width border-bs border-be bg-card pbs-24 pbe-24">
	<div class="with-sidebar items-start gap-x-16 gap-y-10">
		<div class="flex sidebar-side flex-col gap-6">
			<p class="text-sm font-medium text-primary">Install</p>
			<h2 id="install" class="text-title font-semibold text-balance">Add Yomi to Chrome.</h2>
			<p class="text-lg text-pretty text-muted-foreground">
				Yomi is on its way to the Chrome Web Store. Until it is listed, install the latest build by
				hand: it takes a minute, and works in Chrome and other Chromium browsers on a desktop.
			</p>
			<div class="flex flex-wrap items-center gap-3">
				<Button size="lg" href={LINKS.download}>
					<DownloadIcon data-icon="inline-start" />
					Download for Chrome
				</Button>
				<Button size="lg" variant="ghost" href={LINKS.releases}>All releases</Button>
			</div>
			<p class="text-sm text-muted-foreground">
				Free and open source under GPL-3.0. Store listing:
				<a class="text-primary underline-offset-4 hover:underline" href={issue(10)}>issue #10</a>.
			</p>
		</div>

		<Card.Root class="sidebar-main">
			<Card.Header>
				<Card.Title>Load it unpacked</Card.Title>
				<Card.Description>Four steps, once. Chrome keeps it installed after that.</Card.Description>
			</Card.Header>
			<Card.Content>
				<ol class="flex flex-col">
					<li class="flex gap-4 border-be pbe-4">
						<span class="text-sm font-medium text-muted-foreground tabular-nums">1</span>
						<p class="text-sm text-pretty">
							Unzip <span class="font-medium">yomi-chrome.zip</span> into a folder you will keep.
						</p>
					</li>
					<li class="flex gap-4 border-be pbs-4 pbe-4">
						<span class="text-sm font-medium text-muted-foreground tabular-nums">2</span>
						<p class="text-sm text-pretty">
							Open <Kbd>chrome://extensions</Kbd> in the address bar.
						</p>
					</li>
					<li class="flex gap-4 border-be pbs-4 pbe-4">
						<span class="text-sm font-medium text-muted-foreground tabular-nums">3</span>
						<p class="text-sm text-pretty">
							Turn on <span class="font-medium">Developer mode</span>, top right.
						</p>
					</li>
					<li class="flex gap-4 pbs-4">
						<span class="text-sm font-medium text-muted-foreground tabular-nums">4</span>
						<p class="text-sm text-pretty">
							Choose <span class="font-medium">Load unpacked</span> and pick the folder. Yomi opens a
							short welcome page, and you are ready to read.
						</p>
					</li>
				</ol>
			</Card.Content>
		</Card.Root>
	</div>
</section>
