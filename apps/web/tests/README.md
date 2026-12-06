# Playground checks

## Test playground responsiveness

Run this check in desktop Chrome with the Yomi extension disabled. The Playground at `localhost:4321` must have Chrome's Japanese-to-Spanish language pack ready.

From `apps/web`, start the dev server and print the test URL.

```sh
bunx astro dev --background
printf 'http://localhost:4321/@fs%s/tests/playground-responsiveness.html\n' "$PWD"
```

Open the URL, select **Translate strip**, and keep the tab in the foreground. The test passes when the strip finishes translating and the 100 ms timer never waits two seconds. The image URL changes on each reload so the check runs OCR every time.

## Measure translation latency

Run the benchmark in desktop Google Chrome with WebGPU, in a separate profile. The benchmark writes its own translations and series context to the playground's storage.

From `apps/web`, start the dev server and print the benchmark URL.

```sh
bunx astro dev --background
printf 'http://localhost:4321/@fs%s/tests/translation-benchmark.html\n' "$PWD"
```

1. Open the URL, select **Prepare models**, and wait for the Japanese-to-Spanish Chrome language pack and the Yomi models to finish downloading.
2. Reload the page, select **Measure Chrome**, and keep the tab in the foreground. Save the JSON output when the status reads **Complete**.
3. Reload the page, select **Measure Qwen3 4B**, and save the second report.

Each run starts with a cold pass on the first image, then runs five pages with the same model sessions. The run timer starts after the weight check. The per-page total covers the shared `JobRunner` from submission through PNG encoding and ends before the overlay draws. With Qwen3 4B, `firstBubbleMs` is the time from submission until the job sends the reader its first translated and cleaned bubble. The four `stageMs` fields come from User Timing. Translation and cleaning overlap. Chrome also reports session creation time on the first page and one duration per bubble.

Compare `ocrSha256` and `patchSha256` between runs to check the ordered OCR regions and encoded patches. For OCR changes, also check the bottom-left ad in the color sample `ppc-literacy01.jpg`. Its date uses placeholders, so a fully specified date is an OCR error.

The benchmark runs the shared pipeline in a window on the Astro dev server. WASM runs on one thread there. Use the extension's offscreen document to confirm the results before keeping a change that depends on WASM threading, job scheduling, or worker transfers.

## Measure page scheduling

Run this benchmark after any change to how the reader queues jobs or how `JobRunner` runs them. It stacks six pages of one chapter in the playground reader, translates a warm-up page, and then measures how long the page on screen waits in two cases. In the scroll case, the site translates as the user scrolls, and the user jumps from page 1 to page 5 while page 1 translates. In the click case, the user clicks **Translate** on pages 1 and 2, jumps to page 5 and clicks it. The test fails unless every round finishes the pages in the order the reader should pick them: 1, 5, 6, 4 in the scroll case, so the page below goes before the page above, and 1, 5, 2 in the click case.

From `apps/web`, run the Playwright test.

```sh
bunx playwright install chromium
bun run bench:page-scheduling
```

Playwright starts Astro or uses the server on port 4321. If Astro starts in the background and Playwright exits early, run `bunx astro dev status` and set `PORT` to the running server’s port before retrying. By default, a stand-in for Chrome's translator takes the time Chrome's translator took in the translation benchmark, because Chrome for Testing cannot download a language pack. Set `TRANSLATOR=local` to measure with Qwen3 4B. That run needs WebGPU, and the first one downloads the model, about 2.3 GB, into a profile under `node_modules/.cache/page-scheduling-profile`. Set `ROUNDS` to change the number of rounds, three by default.

The test saves its report as `page-scheduling-chrome.json` or `page-scheduling-local.json` under `node_modules/.cache/playwright-results`. Each Qwen scenario starts with empty series context in the benchmark profile. For each round, `visibleMs` measures the time from the jump or click until the complete translation canvas lines up with page 5, and `finishedInOrder` lists the pages in the order they finished. In the scroll case, `nextAfterVisibleMs` is the time from then until page 6 finishes. Each page also gives when its job was requested, started, reached translation and finished.

The page runs the reader with the playground's worker, which is not cross-origin isolated, so WASM runs on one thread. Confirm a change in the extension's offscreen document before you keep it.

## Measure the local model

Run this benchmark after any change to the local model's prompt, answer format, or series context. It translates the reference Japanese text of nine OpenMantra pages with Qwen3 4B, three pages for each of three series in reading order, so OCR does not change the input. The run needs WebGPU, so it runs only on a machine with a GPU, not in CI.

From `apps/web`, run the Playwright test.

```sh
bunx playwright install chromium
bun run bench:local-translation
```

The test starts the dev server, or reuses one on port 4321. Set `PORT` to use another port, for example when another checkout's server already uses 4321. The first run downloads the model, about 2.3 GB, into a profile under `node_modules/.cache/local-translation-profile`. Later runs reuse it. One round takes about a minute after the model loads. Set `ROUNDS` to run more rounds, because sampling makes each round differ by a few percent.

The test saves its report as `local-translation.json` under `node_modules/.cache/playwright-results`. For each page, the report gives the time, the time to its first translation as `firstTranslationMs`, the translations next to OpenMantra's English text, and one entry per request to the model with its prompt and completion tokens, time to first token, and decoding speed, and the answer itself when it did not finish. `pagesWithoutRefresh` gives the median time to the whole page and to its first translation over the pages that did not refresh the summary and glossary. A page that fails both attempts appears with its `error`, the run goes on without adding it to the series context, and the test fails at the end. The run stops when a page finishes without streaming any translation. The test also fails when the dev server reloads the page during a run, and when the model compiles a WebGPU pipeline with the synchronous `createComputePipeline`, which freezes the screen. The report counts those pipelines in `synchronousPipelines`.

## Check OCR quality

Run this check after any change to detection or OCR. It detects and reads every Japanese playground sample and compares the text with each sample's reference. The **OCR quality** workflow runs it on every pull request that changes the engine or the samples.

From `apps/web`, run the Playwright test.

```sh
bunx playwright install chromium
bun run test:ocr-quality
```

The test starts the dev server, or reuses one on port 4321. It hides WebGPU and adds cross-origin isolation headers, so the models run on the WASM path with several threads, as on a device without a GPU. It fails when the character error rate passes 4.5%. On `main` with the cached decoder, the rate is 2.48%. The test saves its report as `ocr-quality.json` under `node_modules/.cache/playwright-results`.

The report gives the total `yomi:read` and the character error rate against the reference text. Each reference line counts the edits to the closest text read on its page, so a line the detector missed counts as fully wrong. Compare two reports page by page through their `sources`. Also check the bottom-left ad of `ppc-literacy01`: its date uses placeholders, so a fully specified date is an OCR error.

To read on WebGPU instead, start the dev server, open `tests/ocr-quality.html` under `/@fs` as in the translation benchmark, and select **Read every sample**.

## Check downloads

Run this check after any change to the overlay, the lettering or downloads. It translates two playground pages with the playground's reader, a stand-in for Chrome's translator and lettering settings other than the defaults, then downloads the first page with **Download translation** and both pages as a ZIP while the second page translates again.

From `apps/web`, run the Playwright test.

```sh
bunx playwright install chromium
bun run test:download
```

The test starts the dev server, or reuses one on port 4321. Its profile under `node_modules/.cache/download-profile` keeps the models between runs, so only the first run downloads them. The page is not cross-origin isolated, like the playground. The pages show at their natural size with a device pixel ratio of 1, so the overlay's canvas has the image's resolution. The test fails when the downloaded PNG differs from the page with its overlay on more than 0.1% of the pixels, when it barely differs from the original page, or when the ZIP does not hold the pages in document order, each one byte for byte as downloaded alone, even when the site hides a page before the ZIP.

## Check the reader

Run this check after any change to how the reader shows a translation. It opens the playground, replaces the worker that translates with a stand-in that needs no model, and presses the shortcuts while a translation is still arriving. It also checks that a download asks for the chosen lettering, in the page's own language and at the size it shows on screen, and that edits made by hand reach the saved page and the download and are discarded only when the user agrees. Shortcuts that Chrome assigns to the extension are covered by `apps/extension/tests/popup.spec.ts`.

From `apps/web`, run the Playwright test.

```sh
bunx playwright install chromium
bun run test:reader
```

## Check manual edits

Run this check after any change to editing a translated page. It translates a playground page with a stand-in for Chrome's translator, edits it by hand, and checks that the next visit shows the edits.

From `apps/web`, run the Playwright test.

```sh
bunx playwright install chromium
bun run test:manual-edits
```

The test starts the dev server, or reuses one on port 4321. It hides WebGPU, so the models run on the WASM path. Each run downloads the models, about 193 MB.

## Check glossary placeholders

Run this check after changing how Chrome's translator gets glossary terms. It translates the 28 OpenMantra lines that contain one of ten names, in Japanese to Spanish and Japanese to English, and counts the lines whose placeholders all came back. Use desktop Google Chrome with both language packs.

From `apps/web`, start the dev server and print the URL.

```sh
bunx astro dev --background
printf 'http://localhost:4321/@fs%s/tests/glossary-placeholders.html\n' "$PWD"
```

Open the URL and select **Measure**. The click lets Chrome download a missing language pack. When the status reads **Complete**, the report lists `placeholdersKept` out of `texts` for each language and, for each line, the text sent with placeholders and the translation.
