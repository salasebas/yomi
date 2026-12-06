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

Each run starts with a cold pass on the first image, then runs five pages with the same model sessions. The run timer starts after the weight check. The per-page total covers the shared `JobRunner` from submission through PNG encoding and ends before the overlay draws. The four `stageMs` fields come from User Timing. Translation and cleaning overlap. Chrome also reports session creation time on the first page and one duration per bubble.

Compare `ocrSha256` and `patchSha256` between runs to check the ordered OCR regions and encoded patches. For OCR changes, also check the bottom-left ad in the color sample `ppc-literacy01.jpg`. Its date uses placeholders, so a fully specified date is an OCR error.

The benchmark runs the shared pipeline in a window on the Astro dev server. WASM runs on one thread there. Use the extension's offscreen document to confirm the results before keeping a change that depends on WASM threading, job scheduling, or worker transfers.

## Check OCR quality

Run this check after any change to detection or OCR. It detects and reads every Japanese playground sample and compares the text with each sample's reference. The **OCR quality** workflow runs it on every pull request that changes the engine or the samples.

From `apps/web`, run the Playwright test.

```sh
bunx playwright install chromium
bun run test:ocr-quality
```

The test starts the dev server, or reuses one on port 4321. It hides WebGPU and adds cross-origin isolation headers, so the models run on the WASM path with several threads, as on a device without a GPU. It fails when the character error rate passes 4.5%. On `main` with the cached decoder, the rate is 3.64%. The test saves its report as `ocr-quality.json` under `node_modules/.cache/playwright-results`.

The report gives the total `yomi:read` and the character error rate against the reference text. Each reference line counts the edits to the closest text read on its page, so a line the detector missed counts as fully wrong. Compare two reports page by page through their `sources`. Also check the bottom-left ad of `ppc-literacy01`: its date uses placeholders, so a fully specified date is an OCR error.

To read on WebGPU instead, start the dev server, open `tests/ocr-quality.html` under `/@fs` as in the translation benchmark, and select **Read every sample**.

## Check glossary placeholders

Run this check after changing how Chrome's translator gets glossary terms. It translates the 28 OpenMantra lines that contain one of ten names, in Japanese to Spanish and Japanese to English, and counts the lines whose placeholders all came back. Use desktop Google Chrome with both language packs.

From `apps/web`, start the dev server and print the URL.

```sh
bunx astro dev --background
printf 'http://localhost:4321/@fs%s/tests/glossary-placeholders.html\n' "$PWD"
```

Open the URL and select **Measure**. The click lets Chrome download a missing language pack. When the status reads **Complete**, the report lists `placeholdersKept` out of `texts` for each language and, for each line, the text sent with placeholders and the translation.
