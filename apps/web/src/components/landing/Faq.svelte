<script lang="ts">
	import * as Accordion from '@yomi/svelte-ui/components/accordion';
	import { LINKS, issue } from '../../landing/links';
	import SectionHeading from './SectionHeading.svelte';
</script>

<section class="content-column flex flex-col gap-12" aria-labelledby="faq">
	<SectionHeading id="faq" eyebrow="FAQ" title="Questions before you install." />

	<Accordion.Root type="single" class="max-w-3xl">
		<Accordion.Item value="privacy">
			<Accordion.Trigger>Does Yomi upload the pages I read?</Accordion.Trigger>
			<Accordion.Content>
				<p>
					No. Finding the text, reading it, removing it and lettering the translation all happen in
					your browser, and both translators run on your device too. Yomi has no server, no account
					and no analytics. The <a href={LINKS.privacy}>privacy statement</a> lists everything it downloads.
				</p>
			</Accordion.Content>
		</Accordion.Item>

		<Accordion.Item value="sites">
			<Accordion.Trigger>Which sites does it work on?</Accordion.Trigger>
			<Accordion.Content>
				<p>
					Any site that shows pages as images: responsive images, lazy-loaded readers, images from
					another domain and images built from a blob. An image needs to be at least 300 pixels on
					its short side, so icons and thumbnails get no button.
				</p>
				<p>
					Readers that draw the page on a canvas or as a CSS background are not covered yet;
					translating any area of the tab is planned in <a href={issue(17)}>issue #17</a>.
				</p>
			</Accordion.Content>
		</Accordion.Item>

		<Accordion.Item value="languages">
			<Accordion.Trigger>Which languages does it read and write?</Accordion.Trigger>
			<Accordion.Content>
				<p>
					It reads Japanese, vertical or horizontal, and writes English or Spanish. Korean and
					Chinese are next, in <a href={issue(4)}>issue #4</a>.
				</p>
			</Accordion.Content>
		</Accordion.Item>

		<Accordion.Item value="quality">
			<Accordion.Trigger>How good are the translations?</Accordion.Trigger>
			<Accordion.Content>
				<p>
					Good enough to follow the story, not a published translation. On the test pages, manga-ocr
					read 16 of 17 bubbles exactly, and a reviewer judged about two in five of Qwen3 4B’s
					translations misleading. The page at the top of this site shows both: most lines land,
					some do not.
				</p>
				<p>
					When a line is wrong, fix it by hand: <strong>Edit bubbles</strong> lets you retype it,
					read a bubble Yomi missed, or remove a wrong one. Your own glossary (<a href={issue(19)}
						>#19</a
					>) and larger models through your own API key (<a href={issue(6)}>#6</a>) are on the way.
				</p>
			</Accordion.Content>
		</Accordion.Item>

		<Accordion.Item value="requirements">
			<Accordion.Trigger>What does my computer need?</Accordion.Trigger>
			<Accordion.Content>
				<p>
					A Chromium browser on a desktop or laptop. Chrome’s translator needs desktop Chrome. The
					local model needs WebGPU and about 3.4 GB of graphics memory; Yomi does not offer it
					without WebGPU. Phones are not supported, because mobile Chrome has no extensions.
				</p>
			</Accordion.Content>
		</Accordion.Item>

		<Accordion.Item value="sizes">
			<Accordion.Trigger>How much does it download, and under which licenses?</Accordion.Trigger>
			<Accordion.Content>
				<p>
					The first translation downloads 117 MB with WebGPU, or 155 MB without it: the detector
					(Apache-2.0), manga-ocr (Apache-2.0) and MI-GAN (MIT). Qwen3 4B (Apache-2.0) adds 2.3 GB
					and the text mask for fast text removal (GPL-3.0) 66 MB, each only if you choose it. The
					lettering font is Comic Neue (OFL), and Yomi itself is
					<a href={LINKS.license}>GPL-3.0</a>.
				</p>
				<p>You can delete any model from Yomi’s settings, and it downloads again when needed.</p>
			</Accordion.Content>
		</Accordion.Item>

		<Accordion.Item value="offline">
			<Accordion.Trigger>Does it work offline?</Accordion.Trigger>
			<Accordion.Content>
				<p>
					Once its models are downloaded, translating needs no connection. The site still has to
					load its pages, of course.
				</p>
			</Accordion.Content>
		</Accordion.Item>

		<Accordion.Item value="cost">
			<Accordion.Trigger>Is it free?</Accordion.Trigger>
			<Accordion.Content>
				<p>
					Yes. Yomi is open source, with no paid tier and nothing to sign up for. The
					<a href={LINKS.repository}>source code is on GitHub</a>.
				</p>
			</Accordion.Content>
		</Accordion.Item>
	</Accordion.Root>
</section>
