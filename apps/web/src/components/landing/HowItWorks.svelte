<script lang="ts">
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import LanguagesIcon from '@lucide/svelte/icons/languages';
	import MousePointer2Icon from '@lucide/svelte/icons/mouse-pointer-2';
	import { Button } from '@yomi/svelte-ui/components/button';
	import * as Item from '@yomi/svelte-ui/components/item';
	import { Spinner } from '@yomi/svelte-ui/components/spinner';
	import { Switch } from '@yomi/svelte-ui/components/switch';
	import SectionHeading from './SectionHeading.svelte';
</script>

<section class="flex flex-col gap-12" aria-labelledby="how-it-works">
	<SectionHeading id="how-it-works" eyebrow="How it works" title="Hover, press, read.">
		Yomi works on the sites you already read on. There is nothing to upload and no reader to switch
		to.
	</SectionHeading>

	<ol class="grid grid-steps gap-4">
		<li class="flex flex-col gap-5 rounded-3xl border bg-card p-6">
			<div aria-hidden="true" class="grid h-28 place-items-center rounded-2xl bg-muted">
				<div class="flex items-end gap-1">
					<Button size="sm" tabindex={-1} class="shadow-md">
						<LanguagesIcon />
						Translate
					</Button>
					<MousePointer2Icon class="size-5 -translate-x-3 translate-y-3 fill-foreground" />
				</div>
			</div>
			<div class="flex flex-col gap-2">
				<h3 class="font-semibold tracking-tight">
					<span class="text-muted-foreground">1</span> Hover a page
				</h3>
				<p class="text-sm text-pretty text-muted-foreground">
					A Translate button appears on any image the size of a manga page. Icons, avatars and
					thumbnails are left alone.
				</p>
			</div>
		</li>
		<li class="flex flex-col gap-5 rounded-3xl border bg-card p-6">
			<div aria-hidden="true" class="grid h-28 place-items-center rounded-2xl bg-muted">
				<Button size="sm" variant="secondary" tabindex={-1} class="shadow-md" disabled>
					<Spinner />
					Reading
				</Button>
			</div>
			<div class="flex flex-col gap-2">
				<h3 class="font-semibold tracking-tight">
					<span class="text-muted-foreground">2</span> Press Translate
				</h3>
				<p class="text-sm text-pretty text-muted-foreground">
					The first time, Yomi downloads the models it needs and shows the progress on the button.
					After that, a page takes seconds.
				</p>
			</div>
		</li>
		<li class="flex flex-col gap-5 rounded-3xl border bg-card p-6">
			<div aria-hidden="true" class="grid h-28 place-items-center rounded-2xl bg-muted">
				<Button size="sm" variant="secondary" tabindex={-1} class="shadow-md">
					<EyeOffIcon />
					Original
				</Button>
			</div>
			<div class="flex flex-col gap-2">
				<h3 class="font-semibold tracking-tight">
					<span class="text-muted-foreground">3</span> Read
				</h3>
				<p class="text-sm text-pretty text-muted-foreground">
					The translation is a layer over the page. Original hides it, because the site's own image
					is never touched.
				</p>
			</div>
		</li>
	</ol>

	<Item.Root variant="muted" class="max-w-3xl">
		<Item.Content>
			<Item.Title>Reading a whole chapter?</Item.Title>
			<Item.Description class="line-clamp-none">
				Turn on Translate this site as I scroll in Yomi's popup, and each page translates as it
				comes into view. Results are saved, so a page you come back to shows its translation at
				once.
			</Item.Description>
		</Item.Content>
		<Item.Actions aria-hidden="true">
			<Switch checked tabindex={-1} />
		</Item.Actions>
	</Item.Root>
</section>
