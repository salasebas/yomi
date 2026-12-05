<script lang="ts">
	import { Button } from '@yomi/svelte-ui/components/button';
	import { LINKS } from '../../landing/links';
	import SectionHeading from './SectionHeading.svelte';
</script>

<section class="flex flex-col items-start gap-5" aria-labelledby="local-first">
	<SectionHeading id="local-first" eyebrow="Privacy" title="Manga stays on your device">
		Yomi processes pages in your browser. No account or analytics.
	</SectionHeading>
	<Button variant="outline" size="sm" href={LINKS.privacy}>Privacy statement</Button>
</section>
