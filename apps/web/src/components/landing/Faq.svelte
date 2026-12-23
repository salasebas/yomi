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
					your browser. Chrome’s translator, Gemini Nano and Qwen3 run on your device. With your own
					API key, only the dialogue and series context go to your provider. Yomi has no server, no
					account and no analytics. The <a href={LINKS.privacy}>privacy statement</a> lists everything
					it downloads.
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
					For readers that draw the page on a canvas, use a CSS background or block the image,
					choose Select area in Yomi’s popup and drag over the page. Yomi translates the selected
					text.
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
					Chrome's translator and the local Qwen3 model use your <a href={issue(19)}>glossary</a>
					for names and terms. Qwen3 also uses your translation notes. Larger models work through your
					own API key. When a line is still wrong, <strong>Edit bubbles</strong> lets you retype it, read
					a bubble Yomi missed, or remove a wrong one.
				</p>
			</Accordion.Content>
		</Accordion.Item>

		<Accordion.Item value="requirements">
			<Accordion.Trigger>What does my computer need?</Accordion.Trigger>
			<Accordion.Content>
				<p>
					A Chromium browser on a desktop or laptop. Chrome’s translator needs desktop Chrome.
					Chrome checks whether your device can run Gemini Nano. Qwen3 needs WebGPU and about 3.4 GB
					of graphics memory; Yomi does not offer it without WebGPU. Phones are not supported,
					because mobile Chrome has no extensions.
				</p>
			</Accordion.Content>
		</Accordion.Item>

		<Accordion.Item value="sizes">
			<Accordion.Trigger>How much does it download, and under which licenses?</Accordion.Trigger>
			<Accordion.Content>
				<p>
					The first translation downloads 163 MB with WebGPU, or 193 MB without it: the detector
					(Apache-2.0), manga-ocr (Apache-2.0) and the text mask (GPL-3.0). AOT-GAN (GPL-3.0) adds
					23 MB the first time a page has text over artwork, and Qwen3 4B (Apache-2.0) 2.3 GB, only
					if you choose it. The lettering fonts, Comic Neue, Bangers and Atkinson Hyperlegible, are
					OFL, and Yomi itself is
					<a href={LINKS.license}>GPL-3.0</a>.
				</p>
				<p>
					Yomi’s settings let you delete the models Yomi downloads. Chrome manages its own language
					packs and the optional Gemini Nano download of several GB.
				</p>
			</Accordion.Content>
		</Accordion.Item>

		<Accordion.Item value="offline">
			<Accordion.Trigger>Does it work offline?</Accordion.Trigger>
			<Accordion.Content>
				<p>
					Once the page and models are downloaded, Chrome’s translator, Gemini Nano and Qwen3 work
					offline. Ollama and LM Studio can also run offline on your computer. The Gemini API,
					OpenAI and OpenRouter need an internet connection.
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
