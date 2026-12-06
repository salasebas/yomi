# Architecture

Yomi translates manga images in place on any website, on the user's device. It reads Japanese, Korean and Chinese and writes English and Spanish, in Chrome and other Chromium browsers. A translator that uses the user's own API key comes next.

## Principles

1. **Images never leave the device.** Detection, OCR, text removal and rendering always run locally.
2. **No backend.** In version 1 the only network traffic is downloading model weights. The API key translator, when it arrives, sends bubble text, never images, and only to the provider the user configured.
3. **Lightest method first.** A flat fill before an inpainting model; Chrome's built-in translator before a downloaded LLM.
4. **Download on demand.** A model downloads the first time a page needs it; a local LLM, only when the user picks one.
5. **The engine is separate from the interface.** `packages/engine` knows nothing about the extension, so another shell can reuse it.

## User flow

1. Installing grants access to all sites, so there is no second prompt. The options page opens with a short welcome.
2. Hovering a manga image shows a **Translate** button. Images smaller than a page, such as icons and avatars, are ignored: the image must be at least 300 pixels on its short side and shown at least 200 pixels.
3. Clicking it translates that image. The first time, the models it needs download together as one download, and every page waiting on them shows its progress.
4. The translation appears in a layer over the image. The page's `<img>` is never modified, so **Original** only hides the layer.
5. The popup's **Translate this site as I scroll** switch translates each image of that site as it enters the viewport.
6. The popup's **Language on this site** sets the language Yomi reads on that site. Japanese is the default, and Korean and Chinese are the others. Each reader downloads the first time Yomi reads its language.
7. The popup's **Enable Yomi** switch pauses the extension across all tabs. Turning it back on resumes the reader without changing its per-site settings.
8. The popup and the options page hold the target language and the translator. The options page also lists the sites with a language or the scroll switch set, the downloaded models and the saved translations.

## Pipeline

One image goes through these steps in order. Steps 4 and 5 are independent and run in parallel.

| Step         | In → out                                       | How                                                                                                                                                                                                                                                                                             |
| ------------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Fetch     | image URL → bitmap                             | The offscreen document fetches the URL with the extension's host permission.                                                                                                                                                                                                                    |
| 1. Detect    | bitmap → text and bubble boxes                 | RT-DETR detector at 640 × 640. An image longer than twice its width, such as a webtoon strip, is split into overlapping tiles. Of two text boxes over the same text, the one with the lower score is dropped, even when one is marked inside a bubble and the other outside.                    |
| 2. Mask      | text boxes → text pixel mask                   | Inside each text box, the minority side of Otsu's threshold: dark strokes on a light bubble, light strokes on a dark one. The mask grows to cover anti-aliasing.                                                                                                                                |
| 3. Read      | text box crops → source text, in reading order | Japanese: manga-ocr, whose encoder reads up to 16 crops in one run. Korean and Chinese: PP-OCRv5, line by line. Rows read top to bottom. Japanese reads each row right to left and Korean left to right. Chinese reads right to left when most of its text runs in columns, else left to right. |
| 4. Translate | all text of the page → translations            | The chosen translator. An LLM gets the whole page in one request with a JSON schema, plus the series context: a short summary, a glossary and the last pages.                                                                                                                                   |
| 5. Remove    | mask → cleaned patches                         | A flat fill when the ring around the text is one color, which covers most bubbles. Otherwise MI-GAN.                                                                                                                                                                                            |
| 6. Render    | patches + translations → overlay               | A canvas in the overlay. The font size steps down until the text fits its box, with a white outline. A Latin word breaks only at the smallest size.                                                                                                                                             |

Each step from 1 to 5 records a User Timing measure, `yomi:detect`, `yomi:read`, `yomi:translate` and `yomi:clean`, in the offscreen document's **Performance** panel.

## Where each part runs

| Context            | Does                                                                                                           |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| Content script     | Finds manga images, shows the button, observes the viewport and renders the overlay inside a shadow root.      |
| Service worker     | Routes messages and creates the offscreen document. Chrome stops it after 30 s idle, so it never runs a model. |
| Offscreen document | Steps 0 to 5: fetching, every model and the Translator API. It has no lifetime limit.                          |
| Popup              | The current site's language and scroll switch, the target language and the translator.                         |
| Options page       | Onboarding, settings, sites, the model manager and the saved translations.                                     |

Model downloads also run in the offscreen document, so they keep going after the popup or the options page closes. Each of those pages opens a port when it loads, gets the downloads running at that moment and then every change to them, so it shows the same progress after a reload. A partial download keeps every file it finished and resumes from the first missing one.

The content script sends the image URL, never pixels: a content script cannot read a cross-origin image, because the canvas becomes tainted. A `blob:` URL is the exception. Only the page's origin can read it, so the content script reads the blob and sends it as a `data:` URL.

The content script and the offscreen document get their code from `packages/reader`. Its `Reader` finds the manga images, shows the buttons and draws the overlay, and hands each job to a `ReaderHost`. In the extension, the host is the port to the offscreen document, where `JobRunner` runs steps 0 to 5. `JobRunner` runs one job at a time, and a page or document holds a single runner: ONNX Runtime has one WASM instance per page, and two runners would run models on it at the same time.

### The playground runs the reader without the extension

The **Try Yomi without the extension** panel at `/playground` mounts the same `Reader` and starts a dedicated Web Worker on the first translation. The worker runs `JobRunner`, so ONNX inference can run while the page responds to clicks and scrolling. The worker asks the page to translate bubble text when the user picks Chrome's translator because the [Translator API is only available in windows](https://developer.chrome.com/docs/ai/translator-api). The playground reader stays off when the extension already runs on the page. It differs from the extension in four ways:

- Each page is read in the language of its sample, instead of one language for the site, so the panel asks only for the language to translate into.
- The models and the saved translations go to the playground's own storage, apart from the extension's.
- The page is not cross-origin isolated, so the WASM models run on one thread and a page takes longer.
- The page has no host permission, so an image from another origin fails to load.

## Models

Each weight file is pinned to a Hugging Face commit and checked against its SHA-256 before use. Every model runs on ONNX Runtime Web, which the extension bundles.

| Stage  | Model                                                              | License    | Size                                         |
| ------ | ------------------------------------------------------------------ | ---------- | -------------------------------------------- |
| Detect | `ogkalu/comic-text-and-bubble-detector`, `detector-v4-s_int8.onnx` | Apache-2.0 | 11 MB                                        |
| Read   | `kha-white/manga-ocr-base`, exported to ONNX, for Japanese         | Apache-2.0 | 86 MB with WebGPU, 117 MB without; see below |
| Read   | PaddleOCR's PP-OCRv5 mobile, for Korean and Chinese                | Apache-2.0 | 18 MB for Korean, 22 MB for Chinese          |
| Remove | `andraniksargsyan/migan`, `migan_pipeline_v2.onnx`                 | MIT        | 27 MB                                        |

manga-ocr is a ViT encoder and a BERT decoder that generates token by token. The engine runs both directly on ONNX Runtime, without Transformers.js: greedy decoding with the 6,144-token vocabulary of `kha-white/manga-ocr-base` is a short loop, and it avoids a second copy of ONNX Runtime. The encoder comes from `onnx-community/manga-ocr-base-ONNX`. With WebGPU, it is the 4-bit `encoder_model_q4f16.onnx` (50 MB). Without WebGPU, it is the int8 `encoder_model_quantized.onnx` (87 MB).

The decoder keeps its attention state between steps. `packages/engine/scripts/export-manga-ocr-kv.py` exports it from `kha-white/manga-ocr-base` as two graphs, and Yomi downloads them from [`salasebas/manga-ocr-kv-cache-onnx`](https://huggingface.co/salasebas/manga-ocr-kv-cache-onnx):

- `cross_kv` turns the encoder output into each layer's cross-attention keys and values, once per batch. It is fp32 on WebGPU (9.5 MB) and int8 on WASM (2.4 MB).
- `decoder_step` reads the last token, the cached self-attention keys and values, and the output of `cross_kv`. It returns the next token's logits and the self-attention cache with one more position. It is int8 (27 MB).

The script checks the cached logits against the full decoder before it quantizes the graphs, and two runs produce identical files. The decoders in `onnx-community/manga-ocr-base-ONNX` have no cache: each step reprocesses the whole prefix and recomputes the cross-attention keys and values over the encoder's 197 positions. optimum cannot export a BERT decoder with a cache, because its BERT export configuration has no past keys and values. [optimum ONNX export with past keys and values](https://huggingface.co/docs/optimum-onnx/en/onnx/usage_guides/export_a_model#exporting-a-model-using-past-keysvalues-in-the-decoder)

### PP-OCRv5 reads Korean and Chinese line by line

manga-ocr reads only Japanese. For Korean and Chinese, Yomi runs PaddleOCR's PP-OCRv5 mobile models. Each language downloads the first time Yomi reads it:

| Language | Recognizer                                     | Size  |
| -------- | ---------------------------------------------- | ----- |
| Chinese  | `PaddlePaddle/PP-OCRv5_mobile_rec_onnx`        | 17 MB |
| Korean   | `PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx` | 13 MB |

A recognizer reads one line of text, and a text box from the detector often holds several lines. Read as one image, the two-line Korean bubble on the playground's Korean page came back empty. So both languages first run the line detector `PaddlePaddle/PP-OCRv5_mobile_det_onnx` (4.8 MB) on each text box. It is a model of its own, so it downloads once for both languages and the options page lists it once, and `packages/engine/src/ocr/pp-ocr.ts` follows PaddleOCR's own pipeline:

1. The line detector reads the text box with a margin of 15% of its shorter side. The crop grows until its shorter side is at least 64 pixels, as the text detection settings of PaddleX's OCR pipeline set it. At 32 pixels, the 30-pixel `糟糕……` bubble on Chinese page 3 gave no line. The detector returns a text probability map.
2. Each area of the map above 0.3 becomes a line when the mean of its own pixels passes 0.6, PaddleOCR's `slow` score mode. The mean over the area's bounding box, the `fast` mode, dropped short lines such as `음...`. Each line grows on every side by its area × 1.5 / perimeter. These values come from `DBPostProcess` in the detector's `inference.yml`. A text box where the detector finds no line is read whole.
3. Pieces of one line are joined. Horizontal lines read from top to bottom, and vertical lines from right to left.
4. Two neighboring lines that overlap after growing split the overlap at its middle. In a three-line Korean bubble, the grown middle line held half of each neighbor and read `아무로도` for `아무래도 좀`.
5. Each line grows by its own thickness at both ends, within the text box, so the dots of an ellipsis that the detector drops stay in the line.
6. A line at least 1.5 times taller than it is wide is vertical, and is turned a quarter counterclockwise, as PaddleOCR turns it.
7. The recognizer reads the lines at a height of 48 pixels, eight at a time, and decodes them greedily with CTC: the best label at each step, with repeats and blanks removed. The labels are the `character_dict` of the model's `inference.yml`, with the blank first and a space last, as PaddleOCR's `CTCLabelDecode` builds them.

Korean joins the lines of a bubble with a space, because it separates words with spaces. Chinese and Japanese join them with nothing. [PaddleOCR text detection](https://www.paddleocr.ai/latest/en/version3.x/module_usage/text_detection.html) · [PaddleOCR text recognition](https://www.paddleocr.ai/latest/en/version3.x/module_usage/text_recognition.html) · [PaddleX OCR pipeline settings](https://github.com/PaddlePaddle/PaddleX/blob/develop/paddlex/configs/pipelines/OCR.yaml)

### Each model runs on its fastest backend

WebGPU is not always faster. The int8 detector's quantized operators run faster on WASM, and the decoder's tiny steps cost more in GPU dispatch than they save. Measured in the offscreen document on an Apple Silicon Mac (Metal 3, 18 threads), cross-origin isolated:

| Model                        | WebGPU         | WASM            | Runs on               |
| ---------------------------- | -------------- | --------------- | --------------------- |
| Detector, one 640 × 640 tile | 377 ms         | 233 ms          | WASM, always          |
| manga-ocr encoder, 17 crops  | 361 ms (q4f16) | 4,945 ms (int8) | WebGPU when available |
| MI-GAN, one crop             | 114 ms         | 406 ms          | WebGPU when available |

The two decoder graphs were measured in headless Chromium 159 with WebGPU and 4 WASM threads. Each run read all 46 Japanese playground pages, and the table gives the total `yomi:read`:

| Decoder graphs                                      | `yomi:read` |
| --------------------------------------------------- | ----------: |
| `cross_kv` fp32 on WebGPU, `decoder_step` on WASM   |      12.4 s |
| `cross_kv` int8 on WASM, `decoder_step` on WASM     |      15.0 s |
| `cross_kv` fp32 on WebGPU, `decoder_step` on WebGPU |      25.7 s |

`cross_kv` runs on WebGPU when available. `decoder_step` runs on WASM, always.

PP-OCRv5 was measured in the same browser. Each run read the text boxes of five Korean and Chinese playground pages and one Japanese page, after a warm-up read. The table gives the total time of `PpOcr.read` in the second of two runs. Every combination read the same text.

| PP-OCRv5 models                             | Six pages |
| ------------------------------------------- | --------: |
| Line detector on WASM, recognizer on WebGPU |    310 ms |
| Both on WebGPU                              |    339 ms |
| Both on WASM                                |    811 ms |
| Line detector on WebGPU, recognizer on WASM |    850 ms |

The line detector runs on WASM, always. The recognizer runs on WebGPU when available.

`detectExecutionProvider()` in `packages/engine/src/gpu.ts` checks for a WebGPU adapter once, and each model's loader picks its backend from the result.

### Cross-origin isolation makes WASM multi-threaded

ONNX Runtime runs WASM on several threads only where `SharedArrayBuffer` exists, which needs cross-origin isolation. The manifest sets `cross_origin_embedder_policy` to `require-corp` and `cross_origin_opener_policy` to `same-origin` for every extension page. The offscreen document still fetches images from any site, because the host permission exempts its requests from CORS and CORP checks.

### The translators

The user picks one translator:

| Translator       | Runs on                          | Notes                                                                                                                                                                                                |
| ---------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome (default) | Chrome's built-in Translator API | On-device, desktop Chrome only. The language pack downloads from the popup or the options page, whose button provides the click Chrome requires. Translates each bubble alone, without page context. |
| Local model      | WebLLM on WebGPU                 | The user downloads a model from the options page (several GB). Not offered without WebGPU.                                                                                                           |

Where the Translator API is missing, the first translation tells the user to choose the local model.

The local model gets one request per page through WebLLM's OpenAI-shaped API. The answer's JSON schema has one required key per text number, `"1"` to `"n"`, so constrained decoding cannot leave a text out. A plain array let Qwen3 4B skip texts on long pages. Qwen3 also opens every answer with an empty `<think></think>` block, even with thinking off, and the parser strips it. An answer that still fails to parse is retried once.

`max_tokens` caps each answer at about three times the longest answer measured. Without the cap, Qwen3 4B sometimes repeats one character, such as `¡`, until the context is full: 3,857 tokens and over three minutes on one 12-text page. The cap for that page is 576 tokens, about 20 seconds, after which the retry starts. A shorter loop can still fit under the cap inside one text, so the parser also rejects a translation longer than 40 characters plus ten per source character. Of 1,724 translations measured, only that loop crossed the limit.

`patches/@mlc-ai%2Fweb-llm@0.2.89.patch` turns off the cache of compiled grammars in WebLLM. WebLLM compiles each JSON schema with xgrammar, whose cache keeps every compiled grammar with no size limit ([xgrammar's `GrammarCompiler`](https://xgrammar.mlc.ai/docs/latest/api/python/grammar_compiler.html)). Pages with a different number of texts need different schemas, and the cached grammars filled xgrammar's WASM memory, which stops at 2 GB: Qwen3 4B aborted with `GrammarMatcherInitError` after 28 pages, and models with a 250,000-token vocabulary, such as Qwen3.5 and Gemma 2, after 4 to 6. With the cache off, Qwen3 4B translated 74 pages in a row. WebLLM 0.2.89 has no option for this, so the patch stays until it does.

The series context comes from the page URL: the series is the host and the path up to the first segment with a digit, and the chapter is the whole path. Reading the next chapter keeps the last two pages; jumping elsewhere keeps only the summary and the glossary. Every four pages, the request also asks the model to refresh the summary and the glossary. Per-site rules were not needed for the readers tested, and a site whose URLs break this rule can get one later.

## Storage

| Store                  | Holds                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Cache API              | ONNX weights, keyed by their pinned URL, and WebLLM weights in the caches WebLLM reads.                                        |
| IndexedDB              | Results per image URL, source language and target language (boxes, source text, translations; no images), and series contexts. |
| `chrome.storage.local` | Settings, including each site's language. Never `storage.sync`.                                                                |

The `unlimitedStorage` permission exempts all of it from quota and eviction. A missing or corrupt model downloads again. An open IndexedDB connection closes as soon as another page asks to delete or upgrade the database, so **Clear saved translations** never waits on a reader tab.

## Manifest V3 rules

- Chrome treats JavaScript and WASM fetched at runtime as remote code, which is forbidden; data is allowed. Only weights download at runtime.
- The extension bundles ONNX Runtime's `ort-wasm-simd-threaded.asyncify.mjs` and `.wasm` as assets, and `useOnnxRuntimeFiles()` points ONNX Runtime at them. ONNX Runtime cannot find them itself: WXT defines `import.meta.url` as `self.location.href` in every entrypoint ([wxt#392](https://github.com/wxt-dev/wxt/issues/392)), which breaks the URL that ONNX Runtime builds for its threads.
- WebLLM downloads each model's library WASM from GitHub unless told otherwise. The `yomi:model-libraries` WXT module in `apps/extension/modules` downloads each library listed in `packages/engine/src/translation/model-libraries.ts` at build time, checks its size and SHA-256, and adds it to the extension under `webllm/`. WebLLM then loads it from the extension with a subresource integrity check.
- Extension pages need `'wasm-unsafe-eval'` in `script-src` to run WASM.
- The `<all_urls>` host permission needs a justification in the Web Store listing: reading manga images from any site and their CDNs. `docs/store-listing.md` has the text.

## Repository layout

| Path                 | Role                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/extension`     | WXT + Svelte. The extension, the product.                                                                                                   |
| `apps/web`           | Astro landing page, the privacy statement and the playground at `/playground`.                                                              |
| `packages/engine`    | Framework-free TypeScript. One folder per stage under `src/`: `detection`, `ocr`, `translation`, `inpainting`, `rendering`, plus `storage`. |
| `packages/reader`    | Svelte. The reader the extension and the playground share: `Reader`, the overlay, `JobRunner` and the Chrome language pack row.             |
| `packages/theme`     | Framework-free CSS tokens shared by every UI package.                                                                                       |
| `packages/svelte-ui` | shadcn-svelte components.                                                                                                                   |

A stage moves to its own package only when it gets a second consumer or dependencies the other stages must not load.

## How the decisions were tested

The playground at `/playground` in `apps/web` holds the test pages: published Japanese manga pages from OpenMantra's dataset with their reference text, the same pages degraded (half resolution, heavy JPEG compression, a scan, upscaled and a long strip), full-color pages with vertical text from Japan's Personal Information Protection Commission, horizontal Japanese text from Pepper&Carrot, and pages embedded the ways reader sites embed them: `srcset`, inside a link, letterboxed with `object-fit: contain`, in a scrolling panel, as a `blob:` URL, from another origin and added after load. Korean and Chinese pages test the other two readers: four Korean and five Simplified Chinese pages from Pepper&Carrot, with the text of its source files as their reference; two Traditional Chinese pages of the Taiwanese Ministry of National Defense's comic; and three pages in a row from two OpenMantra series, lettered in vertical Traditional Chinese and in horizontal Korean by `apps/web/scripts/letter-samples.py`. The Korean pages keep the Japanese layout, whose panels read right to left, as Korean editions of Japanese manga do, but Yomi reads every Korean page left to right. Their texts reach the translator out of order. `apps/web/public/samples/LICENSES.md` lists the sources.

The website publishes the playground so anyone can try Yomi. Only `astro dev` shows the case from another origin, which works only between `localhost` and `127.0.0.1`. An integration in `apps/web/integrations` serves the pinned WebLLM model library at `/webllm/`, in dev and in the build, so the panel offers the local model too.

Unless a point says otherwise, each run loaded the built extension into Chrome for Testing with Playwright and translated into Spanish with Qwen3 4B.

- **WebGPU and the Translator API in the offscreen document.** WebGPU is available there. `Translator` exists in the offscreen document, but Chrome for Testing cannot download a language pack. In Google Chrome, with the Japanese to Spanish pack installed, the Chrome translator translated a playground page.
- **OCR.** On the tested page, manga-ocr read 16 of 17 texts exactly as OpenMantra's reference, with every backend combination.
- **MI-GAN against `mayocream/lama-manga-onnx`.** On the text crops of 20 real pages, MI-GAN left cleaner fills, ran 13 times faster on the CPU and is 7 times smaller (27 MB against 198 MB).
- **The mask.** Otsu's minority side is good enough inside bubbles and over plain backgrounds. It fails on outlined title lettering over textured art, where the outline and the fill fall on different sides. `comic-text-detector` (GPL-3.0, pixel mask) would fix that case and is the next step if it matters.
- **The local model.** Six WebLLM models translated the same 9 OpenMantra pages into Spanish on a test page that uses the engine's prompt, schema and series context, outside the extension. Qwen3 4B and Qwen3 8B translated every page, with a median of 11.2 s and 12.5 s per page. A reviewer judged 50 of the 124 bubbles misleading for Qwen3 4B and 35 for Qwen3 8B, against OpenMantra's English reference. Qwen3.5 4B and Qwen3.5 2B were slower and fell into repetition loops, and Qwen3.5 9B and Gemma 2 2B JPN hit the grammar memory limit before the patch. Qwen3 4B stays the only local model: Qwen3 8B makes fewer mistakes but doubles the download to 4.6 GB and needs 5.7 GB of VRAM.
- **Long reading sessions.** With the patched WebLLM, Qwen3 4B translated 74 pages in a row in one tab; before the patch it aborted after 28.
- **The reader in the playground.** In headless Chromium, with a stand-in for Chrome's translator, the in-page reader translated a published page in 23 s, model downloads included. Turning the switch off and on while two pages were translating left every page translated.
- **Every playground case** translated end to end. A full page takes 12 to 31 seconds with Qwen3 4B: detection about 0.2 s, reading 2 to 6 s, translation 7 to 26 s, and text removal 2 to 7 s alongside the translation. The three-page strip took 45 s. Translation is the slow step.

### What to measure first for page latency

The [translation benchmark](../apps/web/tests/README.md#measure-translation-latency) runs five playground images from Japanese to Spanish through `JobRunner`. It measures the first image with cold sessions, then runs the five images with warm sessions. The total includes fetching and decoding the image, model initialization when needed, storing the result, and encoding PNG patches. The benchmark reports `yomi:detect`, `yomi:read`, `yomi:translate`, and `yomi:clean` separately. Detection and OCR initialize their models before their stage timers start. Mask generation runs inside `yomi:clean`. Translation and cleaning overlap, so their durations cannot be added to get the total.

#### Playground baseline

Measured in Google Chrome 158.0.8127.108 on an Apple M5 Pro with 48 GB of memory. The benchmark used WebGPU and single-threaded WASM. Model weights and Chrome's language pack were already on disk. Times are in seconds.

| Chrome fixture                     | State | Bubbles | Detect |  Read | Translate | Clean | Total |
| ---------------------------------- | ----- | ------: | -----: | ----: | --------: | ----: | ----: |
| Tojime 004                         | Cold  |      17 |   0.58 | 10.34 |      0.27 |  1.74 | 13.43 |
| Tojime 004                         | Warm  |      17 |   0.52 |  9.56 |      0.13 |  1.07 | 11.16 |
| Tojime 007                         | Warm  |      17 |   0.51 | 12.82 |      0.15 |  1.21 | 14.57 |
| Balloon Dream 009                  | Warm  |      17 |   0.53 | 16.28 |      0.15 |  1.20 | 18.04 |
| Tencho Isoro 020 (JPEG quality 12) | Warm  |      13 |   0.54 |  6.51 |      0.11 |  0.67 |  7.74 |
| Tojime 009–011 (strip)             | Warm  |      27 |   1.54 | 20.18 |      0.24 |  1.86 | 23.63 |

Chrome finished the six passes in 88.57 seconds. The median of 91 warm bubble calls was 8.0 ms (1.8–20.8 ms). Creating the first translator session took 148 ms. OCR accounted for 84–90% of each warm page's total.

A separate test used the five OCR outputs and one initialized Chrome translator. Each page ran four pairs of trials in alternating order. Queuing per-bubble calls with `Promise.all` returned identical text and saved a median of 3.1 ms per page (0.5–8.6 ms). Chrome processes the requests sequentially. Joining the bubbles in one call would also need to preserve every boundary and its meaning. [Chrome Translator API](https://developer.chrome.com/docs/ai/translator-api#sequential_translations)

| Qwen3 4B fixture                   | State | Bubbles | Detect |  Read | Translate | Clean | Total |
| ---------------------------------- | ----- | ------: | -----: | ----: | --------: | ----: | ----: |
| Tojime 004                         | Cold  |      17 |   0.52 | 10.22 |     14.59 |  3.99 | 28.60 |
| Tojime 004                         | Warm  |      17 |   0.56 | 10.61 |     10.65 |  2.47 | 21.88 |
| Tojime 007                         | Warm  |      17 |   0.53 | 13.50 |      9.06 |  3.73 | 23.14 |
| Balloon Dream 009                  | Warm  |      17 |   0.52 | 15.82 |     11.64 |  2.17 | 28.03 |
| Tencho Isoro 020 (JPEG quality 12) | Warm  |      13 |   0.53 |  6.24 |      8.07 |  1.38 | 14.87 |
| Tojime 009–011 (strip)             | Warm  |      27 |   1.54 | 19.02 |     15.37 |  4.24 | 35.98 |

Qwen finished the six passes in 152.49 seconds. OCR and translation each took longer than the other on different pages. Translation and cleaning ran alongside each other, and translation took longer on all five warm pages.

For each warm run, subtract detection, OCR, and the longer of translation and cleaning from the job total. This bounds the time outside those four stages to at most 36 ms for Chrome and 53 ms for Qwen. The bound includes fetching and decoding these local fixtures, storing results, and encoding patches. An image fetched over the network can take longer. The job total ends before the reader decodes and draws the patches.

The playground reader also drew both cached translations of Tojime 004 with the font already loaded. From the first PNG decode to the last canvas text draw, it took 4.6 ms for Chrome's result and 2.9 ms for Qwen's result. Each had 17 patches. The canvas timing ends before browser compositing and covers one page per translator.

#### Measured optimization trials

The OCR decoder keeps the original batch for its first 24 steps. After that, it removes finished crops and compacts the existing encoder buffer. Each crop keeps its position in the returned text array.

The table compares warm jobs with Chrome's translator on the same Mac and Chrome configuration as the baseline. Times are in seconds.

| Fixture                            | OCR before | OCR after | Job before | Job after |
| ---------------------------------- | ---------: | --------: | ---------: | --------: |
| Tojime 004                         |      10.31 |     11.67 |      12.04 |     13.88 |
| Tojime 007                         |      13.31 |     13.72 |      15.05 |     15.89 |
| Balloon Dream 009                  |      16.06 |     14.30 |      17.75 |     16.33 |
| Tencho Isoro 020 (JPEG quality 12) |       6.61 |      7.01 |       7.88 |      8.46 |
| Tojime 009–011 (strip)             |      22.77 |     18.16 |      27.07 |     22.31 |

The full run went from 92.55 to 91.92 seconds. The cold job on Tojime 004 went from 12.76 to 15.04 seconds. A paired OCR run kept the encoder and decoder sessions fixed and alternated the order of the variants. On the strip, OCR fell from 22.14 to 18.34 seconds. On Tojime 004 and Tencho Isoro 020, OCR rose by 0.16 seconds each. The repeatable gain was on the strip.

The five benchmark pages kept the same ordered regions and Japanese source. A noisy scan and a color manga page also matched at the crop level across 39 crops. Starting compaction at the first step cut OCR time by a median of 48.5% across the five pages. It also turned empty date boxes into a specific date in the bottom-left ad of the color page (`ppc-literacy01.jpg`). Keep that ad in OCR quality checks. The decoder's dynamic quantization uses extrema across its input tensor, so shrinking a batch can change the token scores of the remaining crops. [ONNX DynamicQuantizeLinear specification](https://onnx.ai/onnx/operators/onnx__DynamicQuantizeLinear.html)

#### Cached decoder state

The decoder with cached attention state, described under [Models](#models), replaced the decoder that reprocesses the whole prefix at every step. The runs used headless Chromium 159 on the same Apple M5 Pro. A stand-in `Translator` returned each text unchanged, so `yomi:translate` stayed under 3 ms. Multi-threaded runs added COOP and COEP headers to every response from the dev server. ONNX Runtime then used 4 WASM threads, its default of half the logical cores with a maximum of 4. [ONNX Runtime Web thread default](https://github.com/microsoft/onnxruntime/blob/v1.31.1/js/web/lib/backend-wasm.ts#L39-L58)

Each run read all 46 Japanese playground pages. Times are the total `yomi:read`, in seconds.

| Backends                   | Full prefix | Cached |
| -------------------------- | ----------: | -----: |
| WebGPU, WASM on one thread |       377.0 |   22.6 |
| WebGPU, WASM on 4 threads  |       114.7 |   12.4 |
| WASM only, on 4 threads    |       209.1 |  121.9 |

Without WebGPU, the int8 encoder on WASM takes most of the remaining time.

With WebGPU, 577 of 583 regions read the same text. The [OCR quality page](../apps/web/tests/README.md#check-ocr-quality) measured a character error rate of 3.64% with the full prefix and 3.71% with the cache: 172 and 175 edits in 4,722 reference characters, with 4 WASM threads. The bottom-left ad of `ppc-literacy01.jpg` read the same text with both decoders.

Dropping the lower-scored of two text boxes over the same text, even when the detector marks one inside a bubble and the other outside, lowered the Japanese rate to 2.52%, 119 edits. The title of one page had been read twice. The same [OCR quality page](../apps/web/tests/README.md#check-ocr-quality) reads the Korean and Chinese playground pages with PP-OCRv5 on WASM:

| Language | Reference characters | Edits | Character error rate |
| -------- | -------------------: | ----: | -------------------: |
| Japanese |                4,722 |   119 |                2.52% |
| Chinese  |                1,064 |   100 |                9.40% |
| Korean   |                  622 |   116 |               18.65% |

Most Chinese edits come from punctuation and missed shouts. In vertical columns, the comma `，` reads as `’`, and the ellipsis `……` as `：`. The detector misses slanted shouts outside bubbles, such as `快點！爭取時間！` in the Defense Online comic. Most Korean edits come from the dots of `...`, which the Korean recognizer drops, and from short bubbles read as the wrong syllables, such as `읍...` and `풍선으로` on the lettered Balloon Dream pages. The detector also misses the caption `코모나 시 장날`, and the small bubble `...이런` reads as `이3`.

The [translation benchmark](../apps/web/tests/README.md#measure-translation-latency) ran with the same stand-in translator and the cached decoder. Times are in seconds.

| Fixture                            | State | Bubbles | Detect | Read | Clean | Total, one thread | Total, 4 threads |
| ---------------------------------- | ----- | ------: | -----: | ---: | ----: | ----------------: | ---------------: |
| Tojime 004                         | Cold  |      17 |   0.61 | 0.69 |  1.29 |              3.30 |             2.86 |
| Tojime 004                         | Warm  |      17 |   0.58 | 0.66 |  1.13 |              2.38 |             1.66 |
| Tojime 007                         | Warm  |      17 |   0.55 | 0.76 |  1.18 |              2.50 |             1.80 |
| Balloon Dream 009                  | Warm  |      17 |   0.53 | 0.79 |  1.05 |              2.38 |             1.74 |
| Tencho Isoro 020 (JPEG quality 12) | Warm  |      13 |   0.52 | 0.41 |  0.63 |              1.57 |             1.12 |
| Tojime 009–011 (strip)             | Warm  |      27 |   1.59 | 1.05 |  1.95 |              4.63 |             3.11 |

Detect, read, and clean come from the run on one thread. The six passes took 16.8 seconds on one thread and 12.3 seconds on 4 threads, against 88.6 seconds for the Chrome baseline. Text removal is now the longest stage on every page.

Three other candidates produced mixed timing results.

| Stage     | Candidate                                            | Result                                                                                                                                                 |
| --------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Detection | Enable the ONNX Runtime CPU arena and memory pattern | Detections matched in all 15 warm trials. The strip took 9.1% longer and the WASM heap grew from 106 to 127 MiB.                                       |
| Cleaning  | Read each MI-GAN crop from the existing page buffer  | Patch boxes and RGBA bytes matched. The median change across five pages was 0.3% faster, with two pages taking longer.                                 |
| Qwen3 4B  | Ask for compact one-line JSON                        | In four pairs with fixed inputs, context, and seed, total translation time rose from 58.0 to 59.8 seconds. Completion tokens rose from 1,695 to 1,773. |

#### What to optimize

- **Text removal.** MI-GAN runs one crop at a time and takes about 1.1 s of a 1.7 s page with Chrome's translator. Test batching the crops that need it, and check the patch bytes and the peak GPU memory. [ONNX Runtime Web performance diagnosis](https://onnxruntime.ai/docs/tutorials/web/performance-diagnosis.html)
- **manga-ocr.** Without WebGPU, the int8 encoder on WASM takes most of the 122 s that 46 pages need. With WebGPU, the encoder output reaches `cross_kv` through CPU memory, and keeping it on the GPU would save a copy per batch. [ONNX Runtime Web I/O binding](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html#keep-tensor-data-on-gpu-io-binding)
- **Qwen3 4B.** Compare completion tokens, prompt tokens, time to first token, retries, and whole-page latency. Start with the output generated for summary and glossary refreshes. Check that names stay consistent and every translation maps to its source bubble. WebLLM 0.2.89 resets the KV cache for Yomi's independent system and user prompts on each page. A repeated system prompt alone provides no cache reuse. [WebLLM request preparation](https://github.com/mlc-ai/web-llm/blob/v0.2.89/src/engine.ts#L1630-L1657) · [WebLLM completion metrics](https://github.com/mlc-ai/web-llm/blob/v0.2.89/src/engine.ts#L1112-L1160)
- **Page scheduling.** Measure click-to-overlay and time until the next page is ready. The reader already queues up to two images against a 50% vertical margin, and jobs wait in submission order. Give the visible job priority before trying a single slot that reads the next page during translation. Keep Qwen requests and series context writes in order. Compare the visible page's latency and peak WASM and GPU memory before keeping any overlap. [Chrome offscreen documents](https://developer.chrome.com/docs/extensions/reference/api/offscreen) · [ONNX Runtime Web performance diagnosis](https://onnxruntime.ai/docs/tutorials/web/performance-diagnosis.html)
- **Image work and rendering.** Trace image fetch and decode, mask creation, PNG encoding and decoding, and the font load and canvas draw in the reader. Moving image work to a worker also adds transfer overhead. Keep time to the first complete bubble separate from time to the full overlay when evaluating progressive drawing. [Chrome Performance panel](https://developer.chrome.com/docs/devtools/performance/reference) · [Transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects)

Run one experiment at a time. Compare repeated runs on the same hardware and check output against the fixtures. For changes that increase concurrency, record peak ONNX and xgrammar WASM heap sizes and GPU memory in the extension. The JavaScript heap does not capture those allocations. The xgrammar limit described above is 2 GB. Compare GPU use against the unchanged run and check for device loss on lower-memory hardware.

## Open decisions

- Whether to offer Qwen3 8B instead of Qwen3 4B. Both get many bubbles wrong.
- Detecting the source language automatically, instead of a setting per site.
