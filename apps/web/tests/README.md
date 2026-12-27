# Playground checks

Run commands from `apps/web`. See the [playground results](../../../docs/benchmark.md#playground) for a sample report.

## Measure translation latency

Use the [extension benchmark](../../extension/README.md#measure-translation-latency) to include Gemini Nano.

1. Run the commands below. Open the printed URL in a separate desktop Chrome profile with WebGPU.
2. Click **Prepare models**. Wait for the Japanese-to-Spanish pack and models to download.
3. Reload, click **Measure Chrome**, and keep the tab visible. Save the JSON at **Complete**.
4. Reload and repeat with **Measure Qwen3 4B**.

```sh
bunx astro dev --background
printf 'http://localhost:4321/@fs%s/tests/translation-benchmark.html\n' "$PWD"
```

Append `?set=previews` to measure the ten manga previews in playground order. The default run uses the original five pages for comparison with published results.

The benchmark saves results and context in playground storage. It runs one cold page, each selected page warm, then reopens each saved page. Downloads and font setup happen before timing.

| Milliseconds               | What the timer covers                                            |
| -------------------------- | ---------------------------------------------------------------- |
| `stageMs.queue`, `lookup`  | Runner wait, then saved text and positions on a cache hit        |
| `prepare`, `image`         | Translator setup, then image fetch and decode                    |
| `detect`, `read`           | Detection and OCR, excluding model initialization                |
| `translate`, `clean`       | Dialogue and background repair in parallel. Never add them.      |
| `save`                     | Writing a fresh result                                           |
| `firstBubbleMs`, `totalMs` | Submission to first clean Qwen bubble and to all encoded patches |
| `drawMs`, `throughDrawMs`  | Final patch decode and draw, and elapsed time through that draw  |

Each row records the selected translator in `selected` and the translator that produced the text in `provenance.actual`. On a cache hit, `fromCache` is true and the durations in `provenance` belong to the original translation. The benchmark rejects results without translator details.

`provenance.elapsedMs` covers the successful call. For the local model and API providers it includes series context reads and writes. For Nano it covers session creation through validation. If Chrome takes over, `fallback.elapsedMs` measures the Nano attempt or the availability check when Nano was unavailable or the check timed out. Chrome fallback time starts after the pack check. When you select Chrome directly, its time includes glossary lookup and term protection.

Chrome session creation and per-text calls fall inside translation. Compare `ocrSha256` and `patchSha256` across runs. Saved text and positions must match the warm run. The final draw excludes browser compositing.

The playground uses one WASM thread. Confirm threading, queue, and transfer changes in the extension.

## Automated checks

Install Chromium once with `bunx playwright install chromium`. Playwright starts Astro or reuses port 4321. For another port, check `bunx astro dev status` and set `PORT`. Reports go to `node_modules/.cache/playwright-results`.

## Measure page scheduling

Run `bun run bench:page-scheduling`. The default uses a Chrome stand-in for three rounds. Set `TRANSLATOR=local` for Qwen3 or `ROUNDS` to change the count. Qwen needs WebGPU and caches 2.3 GB per profile.

Jump to page 5 while page 1 runs. The test expects 1, 5, 6, 4 on scroll and 1, 5, 2 on click. Check `visibleMs`, `nextAfterVisibleMs`, and `finishedInOrder` in `page-scheduling-<translator>.json`.

## Measure the local model

Run `bun run bench:local-translation` with WebGPU. Qwen3 translates nine fixed OpenMantra pages without OCR. The first run downloads 2.3 GB. Set `ROUNDS` for repeats.

Check `local-translation.json` for first text, full page, tokens, errors, and summary refreshes. The test rejects missing streams, reloads, synchronous GPU compilation, and failed retries.

## Check OCR quality

Run `bun run test:ocr-quality` for multithreaded WASM. Compare `sources` in `ocr-quality.json`. The recorded error rate is 2.48%. CI fails above 4.5%. Check that the ad on `ppc-literacy01` keeps its date placeholders.

For WebGPU, open `ocr-quality.html` in place of the benchmark file and select **Read every sample**.

## Check downloads

Run `bun run test:download`. It compares the PNG with the overlay at native resolution, allows 0.1% differing pixels, and checks ZIP order and contents with a hidden page.

## Check the reader

Run `bun run test:reader` for shortcuts during translation and download settings. A stand-in worker replaces the models. See the [popup test](../../extension/README.md#test-the-popup) for Chrome shortcuts.

## Test playground responsiveness

Open `playground-responsiveness.html` in place of the benchmark file. Disable the extension and install Chrome's Japanese-to-Spanish pack. Click **Translate strip**. Keep the tab visible. The 100 ms timer must never stall for two seconds.

## Check glossary placeholders

Open `glossary-placeholders.html` the same way in desktop Chrome. Click **Measure** and allow the English and Spanish packs to download. Check `placeholdersKept` across 28 Japanese lines per language.
