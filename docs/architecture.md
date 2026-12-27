# Architecture

[Translation flow](translation-flow.md) · [Benchmark results](benchmark.md) · [Test commands](../apps/web/tests/README.md) · [Past experiments](#how-the-decisions-were-tested)

## Principles

Yomi reads Japanese manga and draws English or Spanish over it. Images stay on the device. Yomi has no backend. Only a configured API provider receives text and series context.

Start with local fills and Chrome's translator. Download the detector, OCR, and text mask together on first use. Fetch AOT-GAN only for complex backgrounds. Keep the engine independent of the reader.

## User flow

| Action                      | Result                                                                    |
| --------------------------- | ------------------------------------------------------------------------- |
| **Translate**               | Queue the image. Hover over the progress label for the current step.      |
| **Original** or hold Shift  | Hide the overlay without changing the image.                              |
| **Retranslate**             | Ignore the saved result and apply the current settings.                   |
| **Translate as you scroll** | Follow the visible page on this site.                                     |
| **Translate this page**     | Translate until navigation or reload.                                     |
| **Select area**             | Crop a visible canvas, background, or blocked image locally.              |
| **Download**                | Save the full-resolution PNG. Right-click for a ZIP of translated images. |

<details>
<summary>Image size, keyboard shortcuts, menus, and settings</summary>

The reader looks for images with a short side of at least 300 pixels and a displayed size of at least 200 pixels. Below 400 pixels wide, buttons collapse to icons. Keep progress and errors visible when controls are off. See [reader controls](../DESIGN.md#reader).

| Shortcut      | Action                                |
| ------------- | ------------------------------------- |
| `Alt+Shift+M` | Translate the image under the pointer |
| `Alt+Shift+Y` | Select an area                        |
| `Alt+Shift+L` | Capture the last area again           |
| `Alt+Shift+O` | Toggle all overlays                   |
| Hold Shift    | Show the original under the pointer   |

Assign a page shortcut at `chrome://extensions/shortcuts`. Chrome allows four defaults.

The popup controls the target language, translator, and automatic translation. **Enable Yomi** pauses all tabs without losing site settings. Navigating to a new chapter stops single-page translation. Replacing the current history entry does not.

Settings opens on install. Its six sections cover translation, page controls, lettering, shortcuts, history, and storage. **Add a term** preselects bubble text and retranslates the image after saving.

</details>

### When translations overlap

The last image or area you ask to translate wins for each overlapping bubble or block of free text. Select an area to correct a page. Request the image again to use its translation instead. Translating an older area again gives it priority. **Translate as you scroll** and **Translate this page** fill gaps without displacing a manual choice.

The reader matches regions when their source text boxes overlap or their bubbles share more than half of the smaller box. Each region takes over once it has nonempty text and its cleanup patches are ready. The reader draws the whole region or skips it, even when the selection crosses a neighboring bubble. A late response cannot displace a newer result.

Canceling a selection changes nothing. A failed job loses its partial results. Closing an area reveals the next translation underneath, or the original if none remains.

**Original** and Shift show the source for the target's regions, even when another translation won there. Choose **Translation** or release Shift to restore the same request order.

## Pipeline

| Step      | Work                                                                                                            |
| --------- | --------------------------------------------------------------------------------------------------------------- |
| Fetch     | Decode the image URL or cropped PNG.                                                                            |
| Detect    | RT-DETR finds text and bubbles in 640 × 640 tiles. Merge duplicates. Filter out non-bubble text when requested. |
| Read      | manga-ocr reads up to 16 crops per batch in manga order.                                                        |
| Translate | Send the ordered texts to the selected translator.                                                              |
| Clean     | Identify letters and restore the background while translation runs.                                             |
| Draw      | Combine translated text and clean patches on a canvas.                                                          |

[Timing fields](../apps/web/tests/README.md#measure-translation-latency) appear under `yomi:` in the offscreen document's **Performance** panel. The benchmark measures the final draw separately.

A full result can supply bubbles alone. A bubbles-only result cannot supply signs. See [filter measurements](#which-text-bubbles-only-keeps).

Split images taller than twice their width into overlapping tiles. For nested detections keep the larger box. For overlapping duplicates keep the higher score. Read right to left, then top to bottom.

Draw each region when its translation and clean background are ready. Shrink letters to fit. Break Latin words only at the minimum size.

### Text removal starts from a text mask

The mask separates letters from artwork. Yomi samples nearby colors for plain regions and uses AOT-GAN for complex backgrounds. The crop area cannot exceed 512 × 512 pixels.

<details>
<summary>Mask thresholds and crop sizes</summary>

Intersect Otsu strokes with the page mask to protect outlines. Fill inward from the surrounding band, then smooth. On bands within 12 levels of one color, repair compression noise within two dilations and 7 to 24 levels of the band. Protect adjacent unmarked strokes.

For other backgrounds, add a 32-pixel crop margin. Limit the crop by area and scale the fill back to the original letters. See [text removal](#text-removal) and [large crops](#the-largest-crops).

</details>

### Lettering

The preview and reader share the overlay. Each page keeps the font for its translation language. Apps load font bytes locally to avoid site restrictions.

Each bubble starts at the estimated size of the original Japanese characters. Yomi adds the areas of the detected text boxes, divides by the character count, and takes the square root. The count skips spaces and treats each group of three dots from OCR as one ellipsis. Cropping the margins leaves this estimate unchanged.

Outside bubbles, the minimum stays at least 1/110 of the image width.

| Setting  | Values                                                                          |
| -------- | ------------------------------------------------------------------------------- |
| Font     | Comic Neue Bold by default, Bangers for capitals, or Atkinson Hyperlegible Bold |
| Capitals | Off by default                                                                  |
| Minimum  | 6 to 24 screen pixels, default 6.                                               |
| Outline  | None, thin, medium, or thick at 0%, 12%, 22%, or 34% of font size               |

## Where each part runs

| Context            | Does                                                                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content script     | Finds manga images, shows the button, lets the reader select an area, observes the viewport and renders the overlay inside a shadow root.                                          |
| Service worker     | Routes messages, handles the image menu and the shortcuts, captures the visible tab and creates the offscreen document. Chrome stops it after 30 s idle, so it never runs a model. |
| Offscreen document | Fetches images, runs models and translators, and draws downloads. No lifetime limit.                                                                                               |
| Popup              | Language, translator, site controls, setup, area selection, and shortcuts.                                                                                                         |
| Options page       | Preferences, glossary, notes, downloads, history, and stored translations.                                                                                                         |

One `JobRunner` serves each offscreen document. It serializes model runs on the shared ONNX WASM instance and keeps series updates in order. After each image, the [reader picks the next visible page](#page-scheduling).

<details>
<summary>Model downloads, cross-origin images, and area capture</summary>

The offscreen document downloads six files per model at a time. Closing Settings leaves downloads running. Stopping a transfer affects every subscriber. A restart keeps verified files and retries incomplete ones.

Chrome manages Gemini Nano and language packs. When a page opens during a download, it creates a session to join it and shows the progress right away. Recent Chrome versions, checked at 145 and 159, allow this [without a click](https://chromium.googlesource.com/chromium/src/+/refs/tags/145.0.7632.45/third_party/blink/renderer/modules/ai/ai_utils.cc). In versions that need one, such as 138, and after the reader cancels, Yomi shows **Show progress** and checks availability until Chrome reports that the download has finished. A page that joins gets [progress over the bytes left](https://webmachinelearning.github.io/writing-assistance-apis/#create-an-ai-model-object), which starts again at 0, so Yomi saves the last overall progress in `localStorage` and continues from it. Canceling the request aborts the session creation and releases the selectors. [Chrome can continue downloading in the background](https://developer.chrome.com/docs/ai/understand-built-in-model-management).

Send the URL to the offscreen document. Convert page-owned `blob:` images to data URLs first.

For an area, hide overlays for one paint. The worker captures the tab. The content script crops it locally and sends a PNG. The overlay follows its element and respects clipping and pinned bars. Recapture keeps the old result if the area is offscreen.

</details>

### Downloads draw the overlay again

The offscreen document fetches the original and draws the same patches and lettering at full resolution. The last display scale preserves minimum text size. Chrome receives the PNG in 3 MiB chunks.

ZIP entries use padded names in document order. PNGs already use compression. A download link saves either file without the downloads permission. The playground worker uses the same drawing code.

### The playground runs the reader without the extension

The playground starts a worker on the first request and defers to an active extension. The worker calls the page for Chrome translation because the [Translator API](https://developer.chrome.com/docs/ai/translator-api) needs a window.

- A web page cannot add items to Chrome's menu, so the playground has no right-click actions. Its shortcuts are the extension's defaults, and they cannot be remapped.
- The models, saved translations and glossary go to the playground's own storage, apart from the extension's.
- The page is not cross-origin isolated, so the WASM models run on one thread and a page takes longer.
- The page has no host permission, so an image from another origin fails to load.
- Each time the reader selects an area, the playground requests permission to share the tab with `getDisplayMedia` and reads one frame.

## Models

Pin weights to Hugging Face commits and verify SHA-256 before use. The image models run in the bundled ONNX Runtime Web.

| Stage  | Model                                                              | License    | Size                                         |
| ------ | ------------------------------------------------------------------ | ---------- | -------------------------------------------- |
| Detect | `ogkalu/comic-text-and-bubble-detector`, `detector-v4-s_int8.onnx` | Apache-2.0 | 11 MB                                        |
| Read   | `kha-white/manga-ocr-base`, exported to ONNX                       | Apache-2.0 | 86 MB with WebGPU, 117 MB without; see below |
| Remove | The text mask of comic-text-detector                               | GPL-3.0    | 66 MB                                        |
| Remove | `ogkalu/aot-inpainting`, `aot.onnx`                                | GPL-3.0    | 23 MB, the first time a page needs it        |

manga-ocr uses a ViT encoder and a greedy BERT decoder with 6,144 tokens. The encoder uses q4f16 on WebGPU (50 MB) or int8 on WASM (87 MB).

<details>
<summary>OCR and mask model exports</summary>

The decoder keeps its attention state between steps. `packages/engine/scripts/export-manga-ocr-kv.py` exports it from `kha-white/manga-ocr-base` as two graphs, and Yomi downloads them from [`salasebas/manga-ocr-kv-cache-onnx`](https://huggingface.co/salasebas/manga-ocr-kv-cache-onnx):

- `cross_kv` turns the encoder output into each layer's cross-attention keys and values, once per batch. It is fp32 on WebGPU (9.5 MB) and int8 on WASM (2.4 MB).
- `decoder_step` reads the last token, the cached self-attention keys and values, and the output of `cross_kv`. It returns the next token's logits and the self-attention cache with one more position. It is int8 (27 MB).

The script checks the cached logits against the full decoder before it quantizes the graphs, and two runs produce identical files. The decoders in `onnx-community/manga-ocr-base-ONNX` have no cache: each step reprocesses the whole prefix and recomputes the cross-attention keys and values over the encoder's 197 positions. optimum cannot export a BERT decoder with a cache, because its BERT export configuration has no past keys and values. [optimum ONNX export with past keys and values](https://huggingface.co/docs/optimum-onnx/en/onnx/usage_guides/export_a_model#exporting-a-model-using-past-keysvalues-in-the-decoder)

comic-text-detector has three heads on one YOLOv5 backbone: text blocks, a text mask and text lines. `packages/engine/scripts/export-text-segmenter.py` keeps the nodes the mask needs from `mayocream/comic-text-detector-onnx`, with the weights unchanged, and Yomi downloads the result from [`salasebas/comic-text-detector-seg-onnx`](https://huggingface.co/salasebas/comic-text-detector-seg-onnx). It reads a 1,024 × 1,024 image. An image longer than 1.5 times its width, such as a strip, is split into overlapping squares, so its letters keep enough pixels. Yomi processes each tile the first time a region needs it. Where tiles overlap, Yomi combines their masks before removing the letters. [comic-text-detector](https://github.com/dmMaze/comic-text-detector)

</details>

### Each model runs on its fastest backend

WebGPU is not always faster. The int8 detector's quantized operators run faster on WASM, and the decoder's tiny steps cost more in GPU dispatch than they save. Measured in the offscreen document on an Apple Silicon Mac (Metal 3, 18 threads), cross-origin isolated:

| Model                        | WebGPU         | WASM            | Runs on               |
| ---------------------------- | -------------- | --------------- | --------------------- |
| Detector, one 640 × 640 tile | 377 ms         | 233 ms          | WASM, always          |
| manga-ocr encoder, 17 crops  | 361 ms (q4f16) | 4,945 ms (int8) | WebGPU when available |
| AOT-GAN, 64 × 128 input      | 18 ms          | 166 ms          | WebGPU when available |
| AOT-GAN, 120 × 300 input     | 41 ms          | 418 ms          | WebGPU when available |

The two decoder graphs were measured in headless Chromium 159 with WebGPU and 4 WASM threads. Each run read all 46 Japanese playground pages, and the table gives the total `yomi:read`:

| Decoder graphs                                      | `yomi:read` |
| --------------------------------------------------- | ----------: |
| `cross_kv` fp32 on WebGPU, `decoder_step` on WASM   |      12.4 s |
| `cross_kv` int8 on WASM, `decoder_step` on WASM     |      15.0 s |
| `cross_kv` fp32 on WebGPU, `decoder_step` on WebGPU |      25.7 s |

`cross_kv` runs on WebGPU when available. `decoder_step` runs on WASM, always.

`detectExecutionProvider()` in `packages/engine/src/gpu.ts` checks for a WebGPU adapter once, and each model's loader picks its backend from the result.

### Cross-origin isolation makes WASM multi-threaded

ONNX Runtime runs WASM on several threads only where `SharedArrayBuffer` exists, which needs cross-origin isolation. The manifest sets `cross_origin_embedder_policy` to `require-corp` and `cross_origin_opener_policy` to `same-origin` for every extension page. The offscreen document still fetches images from any site, because the host permission exempts its requests from CORS and CORP checks.

### The translators

The user picks one translator:

| Translator       | Runs on                                                                | Notes                                                                                                                                                                                                |
| ---------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome (default) | Chrome's built-in Translator API                                       | On-device, desktop Chrome only. The language pack downloads from the popup or the options page, whose button provides the click Chrome requires. Translates each bubble alone, without page context. |
| Gemini Nano      | Chrome’s [Prompt API](https://developer.chrome.com/docs/ai/prompt-api) | Optional in the extension. Reads the text of the current page and up to two previously translated pages on the device. Chrome manages the model, which takes several GB.                             |
| Local model      | WebLLM on WebGPU                                                       | The user downloads a model from the options page (several GB). Not offered without WebGPU.                                                                                                           |
| Your API key     | The provider the user configured                                       | Gemini, or an OpenAI-compatible endpoint: OpenAI, OpenRouter, or Ollama and LM Studio on the user's computer. Extension only. The playground offers Chrome’s translator and the local WebLLM model.  |

Chrome translates each region separately. Once glossary retries finish, the reader can [show the first region](chrome-dialogue.md) while cleanup continues. Nano validates a whole page and falls back to Chrome when needed. Qwen and API providers can stream regions. Yomi waits for each region's clean background before drawing.

<details>
<summary>Setup, provider requests, and validation</summary>

Where the Translator API is missing, the first translation asks the user to choose another translator: the local model where WebGPU exists, and the API key in the extension. The choice becomes the setting and opens the settings, where the user downloads the model or enters the key.

Gemini Nano uses a fresh session per page. Its history follows the same series and chapter rules as WebLLM, with separate storage per target language and no summary or glossary. It receives numbered Japanese lines and, for previous pages, their translations. The offscreen document accepts the whole response before drawing a bubble. If the model is unavailable, a session exceeds 30 seconds, or an answer fails validation, Yomi translates the entire page with Chrome’s installed language pack. Without that pack it points to Settings. Cancellation stops the request. As with other translators, use **Retranslate** to replace a saved translation after switching.

Hover over **Original** or **Translation** to see who translated the page and whether Yomi reused a saved result. Older results show an unknown translator. When Chrome replaces Nano, the tooltip reports why and shows each duration separately. Yomi records an unavailable model, a timeout during the availability check or translation, a rejected answer, or another failure. It discards the raw error.

The API key translator calls the provider through the [AI SDK](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data): `@ai-sdk/google` for Gemini, which sends the key in the `x-goog-api-key` header, and `@ai-sdk/openai-compatible` for the rest, which sends it as a bearer token in `Authorization`. The offscreen document has no `chrome.storage`, so it asks the service worker for the provider, model and key, and the service worker answers only the offscreen document. A server on the user's computer takes an address instead of a key; Ollama accepts the extension's requests only when it starts with `OLLAMA_ORIGINS=chrome-extension://*`. The request holds the page prompt and nothing else: the numbered texts, the target language and the series context, never an image. It uses the same prompt, keyed JSON schema, stream parser and retry as the local model, with the schema sent as a structured output. That schema leaves out `minLength`, which OpenAI's strict structured outputs reject; the parser still rejects an empty translation. A provider's 400, 401, 403 or 404, or an unreachable local server, points the user to the settings. Only the offscreen document bundles the AI SDK.

The local model gets one request per page through WebLLM's OpenAI-shaped API. The answer's JSON schema has one required key per text number, `"1"` to `"n"`, so constrained decoding cannot leave a text out. A plain array let Qwen3 4B skip texts on long pages. Qwen3 also opens every answer with an empty `<think></think>` block, even with thinking off, and the parser strips it. An answer that still fails to parse is retried once.

The answer streams, so the reader draws a page bubble by bubble. `PageAnswerStream` reports each translation as soon as its JSON string closes, and skips a translation that the check of the whole answer would reject. Text removal runs alongside the translation, so the pipeline sends a text region to the reader once the region has both its translation and its cleaned patches. The finished page then replaces the bubbles. Yomi saves it and writes the series context only after the whole page, as before. When an answer fails its check, the retry draws every bubble again. See [Bubbles as the local model writes them](#bubbles-as-the-local-model-writes-them) for the measurements.

`max_tokens` caps each answer at about three times the longest answer measured. Without the cap, Qwen3 4B sometimes repeats one character, such as `¡`, until the context is full: 3,857 tokens and over three minutes on one 12-text page. The cap for that page is 576 tokens, about 20 seconds, after which the retry starts. A shorter loop can still fit under the cap inside one text, so the parser also rejects a translation longer than 40 characters plus ten per source character. Of 1,724 translations measured, only that loop crossed the limit.

</details>

<details>
<summary>Why Yomi patches WebLLM</summary>

`patches/@mlc-ai%2Fweb-llm@0.2.89.patch` makes two changes to WebLLM. WebLLM 0.2.89 has no option for either, so the patch stays until it does.

The patch turns off the cache of compiled grammars. WebLLM compiles each JSON schema with xgrammar, whose cache keeps every compiled grammar with no size limit ([xgrammar's `GrammarCompiler`](https://xgrammar.mlc.ai/docs/latest/api/python/grammar_compiler.html)). Pages with a different number of texts need different schemas, and the cached grammars filled xgrammar's WASM memory, which stops at 2 GB: Qwen3 4B aborted with `GrammarMatcherInitError` after 28 pages, and models with a 250,000-token vocabulary, such as Qwen3.5 and Gemma 2, after 4 to 6. With the cache off, Qwen3 4B translated 74 pages in a row.

The patch also compiles every WebGPU pipeline of the model while the model loads. A model library holds several WebGPU modules, and the loader WebLLM takes from TVM's web runtime asks only the first module for its kernels ([TVM's `asyncLoadWebGPUPipelines`](https://github.com/apache/tvm/blob/46e6e596c8603e2d90b5d4d0d72fd4a39495e067/web/src/runtime.ts#L2254-L2311)). For Qwen3 4B, that module holds 4 of the library's 106 kernels. The others, for prefill, decode and sampling, compiled on first use with the synchronous `createComputePipeline`: over 40 during the first request. Chrome compiles such a pipeline on the main thread of its GPU process, which also draws every tab, so the first request after loading froze the screen ([#52](https://github.com/salasebas/yomi/issues/52)). With Metal's shader cache cold, one frame took 1.0 s. The patch keeps every WebGPU module the library loads and compiles all 106 kernels with [`createComputePipelineAsync`](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/createComputePipelineAsync), which Chrome runs on worker threads.

</details>

WebLLM and the API translator share context. The host and path before the first segment containing a digit identify a series. The full path identifies a chapter. Keep the last two pages for the next chapter. Other jumps retain only the summary and glossary. Refresh both every four pages.

### The reader's glossary and notes

Terms apply across languages. A hostname match takes priority over a global term. Import and export JSON through Settings. The extension edits terms in a separate window to protect input from the site. The playground uses an inline form. BroadcastChannel updates open editors.

<details>
<summary>Translation notes, placeholders, and glossary tests</summary>

Qwen receives matching terms and notes before series context. Omit conflicting history and glossary entries. The summary may retain an old name until refresh. Notes control honorifics, tone, and up to 300 characters of instructions.

Chrome receives numbered placeholders such as `{1}`. Match the earliest term, then the longest at that position. Restore the requested names after translation. Retry a line without terms if Chrome loses a placeholder.

The [placeholder check](../apps/web/tests/README.md#check-glossary-placeholders) translates the 28 OpenMantra lines that contain one of ten names with Chrome's translator. Before choosing `{n}`, twelve formats ran on the same lines in headless Google Chrome 158; the table counts the lines where every placeholder came back.

| Placeholder                       | Japanese → Spanish | Japanese → English |
| --------------------------------- | -----------------: | -----------------: |
| `{1}`                             |                 28 |                 28 |
| `[1]`                             |                 28 |                 28 |
| `<1>`                             |                 27 |                 27 |
| `#1`                              |                 27 |                 28 |
| `__1__`                           |                 22 |                 27 |
| The term's translation, unchanged |                 17 |                 12 |
| `⟦1⟧`                             |                 19 |                 19 |
| `X1`                              |                 15 |                 26 |
| `ZX1Q`                            |                 18 |                 26 |
| `XQZA`                            |                 21 |                 25 |
| `<b1/>`                           |                 14 |                 12 |
| `TERM1`                           |                  1 |                  2 |

`[1]` also survived, but it moved honorifics to the wrong side, as in `[2] Sr.` for `相川さん`, while `{1}` kept the sentence closest to the translation without placeholders. Placeholders still change some sentences: `相川さんもいっぱい膨らませちゃってください!` became `¡Por favor, infla un montón de {2}!`, where Aikawa turns from the person addressed into what gets inflated. With the shipped code, all 28 lines kept their placeholders in both languages.

When WebLLM translates a page again, it omits the earlier translation of that page from its history. This prevents the model from copying a translation that predates a new glossary term.

</details>

## Storage

| Store                  | Holds                                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cache API              | ONNX weights, keyed by their pinned URL, and WebLLM weights and model libraries in the caches WebLLM reads.                                                              |
| IndexedDB              | Translations, image keys, page URLs and titles, series contexts, save times, glossary terms, translator, API provider, fallback reason and durations.                    |
| `chrome.storage.local` | Settings, including translation notes, and the API key translator's provider, model and key under their own key, which content scripts never read. Never `storage.sync`. |

Use **Retranslate** to apply glossary or notes changes to a saved translation. **Add a term** translates the current image again when you save the term.

Yomi never caches a screenshot or an area translation. Outside incognito tabs, the selected text can still enter the translator’s series context. The API key translator sends the text and series context to the configured provider.

At startup, Yomi drops obsolete files from active model caches. Remove a retired cache explicitly when dropping its last model. Pin each WebLLM library at `webllm/<sha256>/<file>` to prevent stale downloads.

<details>
<summary>Cache cleanup and library replacement</summary>

The `unlimitedStorage` permission exempts all of it from quota and eviction. A missing or corrupt model downloads again. When the offscreen document or the playground worker starts, it deletes every file in the model caches that no model of the running version lists for WebGPU, WASM or the local LLM, such as the weights a newer version replaced or a model file pinned to an older commit. It reads only the caches that current models use, so a change that drops the last model of a cache, such as the last local LLM, must delete that cache itself. An open IndexedDB connection closes as soon as another page asks to delete or upgrade the database, so **Clear saved translations** never waits on a reader tab.

A model library is replaced by pinning the new one in `packages/engine/src/translation/model-libraries.ts`. Each app serves a library at `webllm/<sha256>/<file>`, so a library with other bytes gets a new URL even when its file name stays the same. WebLLM 0.2.89 keeps every library it loads from an `http` URL without `localhost` in its `webllm/wasm` cache, keyed by that URL, and returns the stored copy on every later load before checking it against the pinned SHA-256 ([WebLLM's `reloadInternal`](https://github.com/mlc-ai/web-llm/blob/v0.2.89/src/engine.ts#L415-L449)). Under a fixed URL, the playground would load the old library and fail that check on every load ([#79](https://github.com/salasebas/yomi/issues/79)). The startup cleanup deletes every entry in `webllm/wasm` that is not the URL where the running version serves a current library, so the old library does not stay on disk. The extension and `astro dev` load libraries from a `chrome-extension://` or `localhost` URL, which WebLLM does not store.

</details>

Yomi uses the image URL as the cache key with the target language. For data URLs, including images read from blob URLs, it stores the SHA-256 hash of the URL to avoid saving the image.

A job from an incognito tab saves neither its result nor the series context. The offscreen document reads `incognito` from the tab of the port that sent the job, because in Chrome's default `spanning` mode incognito tabs share the extension's process and IndexedDB. [Incognito manifest key](https://developer.chrome.com/docs/extensions/reference/manifest/incognito)

Saved translations and series context expire after one, seven, or 30 days, or stay until cleared. Jobs and Settings remove expired records. History groups results by page and supports undo.

<details>
<summary>Expiry, history, and database upgrades</summary>

Results and series contexts stay until the user clears them, or until one day, one week or 30 days after they were last saved, as set under **Auto-delete translations** in the options page. Each job deletes the expired ones before it looks for its own result, and the options page does the same when it opens and when the setting changes. Nothing deletes them while Yomi is idle, because the service worker only routes messages.

**History** lists the results newest first, one row per run of results saved on the same page, with a link to that page. Each result keeps the page's URL and `document.title` for it. Deleting a row deletes its results and the series context of its page, and a toast offers to undo it. Version 3 of the database added the page, the image key and the save times. Upgrades from earlier versions clear saved translations and series contexts because the old records lack the referring page address or save time. Version 4 adds the glossary store and keeps version 3 translations and series contexts. The upgrade also preserves the glossary from earlier builds.

The storage card shows the size of IndexedDB from `usageDetails` in `navigator.storage.estimate()`, which only Chromium reports. In the extension's origin, IndexedDB holds only Yomi's database, because WebLLM keeps its weights in the Cache API.

</details>

## Manifest V3 rules

- Chrome treats JavaScript and WASM fetched at runtime as remote code, which is forbidden; data is allowed. Only weights download at runtime.
- The extension bundles ONNX Runtime's `ort-wasm-simd-threaded.asyncify.wasm` as an asset, the `yomi:onnx-runtime` WXT module in `apps/extension/modules` copies its `ort-wasm-simd-threaded.asyncify.mjs` under `onnx-runtime/`, and `useOnnxRuntimeFiles()` points ONNX Runtime at both. ONNX Runtime cannot find them itself: WXT defines `import.meta.url` as `self.location.href` in every entrypoint ([wxt#392](https://github.com/wxt-dev/wxt/issues/392)), which breaks the URL that ONNX Runtime builds for its threads. The `.mjs` cannot be a `?url` asset: in development that URL points at WXT's dev server, and ONNX Runtime imports a loader from another origin through a `blob:` URL, which the extension's CSP blocks.
- WebLLM downloads each model's library WASM from GitHub unless told otherwise. The `yomi:model-libraries` WXT module in `apps/extension/modules` downloads each library listed in `packages/engine/src/translation/model-libraries.ts` at build time, checks its size and SHA-256, and adds it to the extension at `webllm/<sha256>/<file>`. WebLLM then loads it from the extension with a subresource integrity check.
- Extension pages need `'wasm-unsafe-eval'` in `script-src` to run WASM.
- The `<all_urls>` host permission needs a justification in the Web Store listing: reading manga images from any site and their CDNs. `docs/store-listing.md` has the text.

## Repository layout

| Path                 | Role                                                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/extension`     | WXT + Svelte. The extension, the product.                                                                                                                     |
| `apps/web`           | Astro landing page, the privacy statement and the playground at `/playground`.                                                                                |
| `packages/engine`    | Framework-free TypeScript. One folder per stage under `src/`: `detection`, `ocr`, `translation`, `inpainting`, `rendering`, plus `storage`.                   |
| `packages/reader`    | Svelte. The reader the extension and the playground share: `Reader`, the overlay, `JobRunner`, and the state and rows of the models Yomi and Chrome download. |
| `packages/theme`     | Framework-free CSS tokens shared by every UI package.                                                                                                         |
| `packages/svelte-ui` | shadcn-svelte components.                                                                                                                                     |

A stage moves to its own package only when it gets a second consumer or dependencies the other stages must not load.

## How the decisions were tested

Start with the [latest benchmark](benchmark.md). The experiments below used different builds and hardware settings. Compare runs only within the same experiment.

<details>
<summary>Playground fixtures, setup, and original checks</summary>

Use the [playground fixtures](../apps/web/public/samples/LICENSES.md) for originals, degraded scans, strips, and color pages. The cross-origin case needs Astro dev on localhost and 127.0.0.1.

- The offscreen document supported WebGPU. Chrome for Testing needed a translator stand-in.
- The original OCR check matched 16 of 17 texts. Use the [corpus check](../apps/web/tests/README.md#check-ocr-quality) for regressions.
- After the WebLLM patch, Qwen3 completed 74 pages in one tab. With cold shaders on M5 Pro, the longest initial frame fell from about one second to 92–94 ms.

[Full experiment log at the original revision](https://github.com/salasebas/yomi/blob/00dcc3aef23223bf9fa53b559abe09275468d580/docs/architecture.md#how-the-decisions-were-tested)

</details>

### Which text bubbles only keeps

Bubbles-only filtering drops text outside detected speech bubbles before OCR.

<details>
<summary>Method and results</summary>

Issue #21 asked how often the detector labels narration boxes `text_free`, and whether the setting should keep them. The detector ran on the 46 Japanese playground pages in headless Chromium. Each page was then checked by eye, with the detector's boxes drawn over it.

The detector kept 580 text boxes: 538 labeled `text_bubble` and 42 labeled `text_free`. The 42 `text_free` boxes hold this text:

| Text                                                      | Boxes |
| --------------------------------------------------------- | ----: |
| Text in the scene: phone screens, messages, ads and signs |    23 |
| Speech: shouts, asides, a laugh and a thought             |     6 |
| Titles of the privacy manga                               |     4 |
| No text: two photos, a blank sheet and surprise lines     |     4 |
| Sound effects, もそ and ガー                              |     2 |
| Footnotes                                                 |     2 |
| A narration caption                                       |     1 |

Filter by containment. Labels disagreed with bubble geometry in five boxes. The filter kept 13 of 14 captions and missed a translucent caption in Pepper&Carrot episode 4. Only two detected boxes contained sound effects.

</details>

### What to measure first for page latency

Compare the whole page and the first readable bubble. Translation and cleanup overlap.

Use the [translation benchmark](../apps/web/tests/README.md#measure-translation-latency). Detection and OCR exclude model initialization. Mask generation counts toward cleanup. Older totals end before drawing.

#### Playground baseline

Chrome handled bubble requests sequentially. In this test, queuing them all at once saved a median of only 3.1 ms per page.

<details>
<summary>Method and results</summary>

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

Qwen took 152.49 s across six passes. Drawing a saved Tojime 004 with fonts loaded took 4.6 ms for Chrome and 2.9 ms for Qwen, before compositing.

</details>

#### Measured optimization trials

Compacting the OCR batch after 24 steps preserves the difficult date example.

<details>
<summary>Method and results</summary>

The OCR decoder keeps the original batch for its first 24 steps. After that, it removes finished crops and compacts the existing encoder buffer. Each crop keeps its position in the returned text array.

The table compares warm jobs with Chrome's translator on the same Mac and Chrome configuration as the baseline. Times are in seconds.

| Fixture                            | OCR before | OCR after | Job before | Job after |
| ---------------------------------- | ---------: | --------: | ---------: | --------: |
| Tojime 004                         |      10.31 |     11.67 |      12.04 |     13.88 |
| Tojime 007                         |      13.31 |     13.72 |      15.05 |     15.89 |
| Balloon Dream 009                  |      16.06 |     14.30 |      17.75 |     16.33 |
| Tencho Isoro 020 (JPEG quality 12) |       6.61 |      7.01 |       7.88 |      8.46 |
| Tojime 009–011 (strip)             |      22.77 |     18.16 |      27.07 |     22.31 |

The repeatable gain was on the strip. Paired OCR fell from 22.14 to 18.34 s. Two shorter pages each took 0.16 s longer.

The five benchmark pages kept the same ordered regions and Japanese source. A noisy scan and a color manga page also matched at the crop level across 39 crops. Starting compaction at the first step cut OCR time by a median of 48.5% across the five pages. It also turned empty date boxes into a specific date in the bottom-left ad of the color page (`ppc-literacy01.jpg`). Keep that ad in OCR quality checks. The decoder's dynamic quantization uses extrema across its input tensor, so shrinking a batch can change the token scores of the remaining crops. [ONNX DynamicQuantizeLinear specification](https://onnx.ai/onnx/operators/onnx__DynamicQuantizeLinear.html)

</details>

#### Cached decoder state

Caching attention state avoids decoding the entire prefix at every step.

<details>
<summary>Method and results</summary>

The decoder with cached attention state, described under [Models](#models), replaced the decoder that reprocesses the whole prefix at every step. The runs used headless Chromium 159 on the same Apple M5 Pro. A stand-in `Translator` returned each text unchanged, so `yomi:translate` stayed under 3 ms. Multi-threaded runs added COOP and COEP headers to every response from the dev server. ONNX Runtime then used 4 WASM threads, its default of half the logical cores with a maximum of 4. [ONNX Runtime Web thread default](https://github.com/microsoft/onnxruntime/blob/v1.31.1/js/web/lib/backend-wasm.ts#L39-L58)

Each run read all 46 Japanese playground pages. Times are the total `yomi:read`, in seconds.

| Backends                   | Full prefix | Cached |
| -------------------------- | ----------: | -----: |
| WebGPU, WASM on one thread |       377.0 |   22.6 |
| WebGPU, WASM on 4 threads  |       114.7 |   12.4 |
| WASM only, on 4 threads    |       209.1 |  121.9 |

Without WebGPU, the int8 encoder on WASM takes most of the remaining time.

With WebGPU, 577 of 583 regions read the same text. The [OCR quality page](../apps/web/tests/README.md#check-ocr-quality) measured a character error rate of 3.64% with the full prefix and 3.71% with the cache: 172 and 175 edits in 4,722 reference characters, with 4 WASM threads. The bottom-left ad of `ppc-literacy01.jpg` read the same text with both decoders. Both rates predate the duplicate-box fix: a text the detector reported twice was read twice, and every repeated character counted as an edit. With the fix, `main` reads at 2.48%, 117 edits.

The [translation benchmark](../apps/web/tests/README.md#measure-translation-latency) ran with the same stand-in translator and the cached decoder. Times are in seconds.

| Fixture                            | State | Bubbles | Detect | Read | Clean | Total, one thread | Total, 4 threads |
| ---------------------------------- | ----- | ------: | -----: | ---: | ----: | ----------------: | ---------------: |
| Tojime 004                         | Cold  |      17 |   0.61 | 0.69 |  1.29 |              3.30 |             2.86 |
| Tojime 004                         | Warm  |      17 |   0.58 | 0.66 |  1.13 |              2.38 |             1.66 |
| Tojime 007                         | Warm  |      17 |   0.55 | 0.76 |  1.18 |              2.50 |             1.80 |
| Balloon Dream 009                  | Warm  |      17 |   0.53 | 0.79 |  1.05 |              2.38 |             1.74 |
| Tencho Isoro 020 (JPEG quality 12) | Warm  |      13 |   0.52 | 0.41 |  0.63 |              1.57 |             1.12 |
| Tojime 009–011 (strip)             | Warm  |      27 |   1.59 | 1.05 |  1.95 |              4.63 |             3.11 |

Detect, read, and clean come from the run on one thread. The six passes took 16.8 seconds on one thread and 12.3 seconds on 4 threads, against 88.6 seconds for the Chrome baseline. At that point, text removal was the longest stage on every page.

Three other candidates produced mixed timing results.

| Stage     | Candidate                                            | Result                                                                                                                                                 |
| --------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Detection | Enable the ONNX Runtime CPU arena and memory pattern | Detections matched in all 15 warm trials. The strip took 9.1% longer and the WASM heap grew from 106 to 127 MiB.                                       |
| Cleaning  | Read each MI-GAN crop from the existing page buffer  | Patch boxes and RGBA bytes matched. The median change across five pages was 0.3% faster, with two pages taking longer.                                 |
| Qwen3 4B  | Ask for compact one-line JSON                        | In four pairs with fixed inputs, context, and seed, total translation time rose from 58.0 to 59.8 seconds. Completion tokens rose from 1,695 to 1,773. |

</details>

#### Local model trials

Longer prompts and reused chat turns did not reliably shorten translation.

<details>
<summary>Method and results</summary>

Each trial ran on the [local translation benchmark](../apps/web/tests/README.md#measure-the-local-model), nine OpenMantra pages with Qwen3 4B on the Apple M5 Pro. With JSON answers a round takes a median of 64.3 seconds. None was kept.

| Trial                                              | Result                                                                                                                                                                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Numbered lines instead of JSON                     | Pages without a refresh took 20% less time, but in 3 of 7 rounds the model wrote all 16 translations of one page on the first line and looped until `max_tokens`. A grammar that banned `2. ` inside a line looped in 1 of 6 rounds. |
| Previous pages as earlier chat turns, for KV cache | Only the third page of a series reused the cache, and the second page took about 0.6 s longer.                                                                                                                                       |
| Previous pages without the Japanese                | Pages without a refresh took 3% less time, inside run-to-run noise.                                                                                                                                                                  |
| Qwen3 1.7B instead of Qwen3 4B                     | Finished pages took about 40% less time, but 5 of 22 requests looped until `max_tokens` and one page failed.                                                                                                                         |

</details>

#### Visual context for dialogue

These trials compare translation quality with and without visual context.

<details>
<summary>Method and results</summary>

Keep Qwen3 4B with text alone. In [#31](https://github.com/salasebas/yomi/issues/31), all three English hits with artwork came from one line. On Rasetugari 039, line 9, Qwen3.5 wrote "I'm starting to regain my senses" without the page and "He's starting to regain his senses" with it. On Balloon Dream 009, line 3, it still called Mizuki "this guy" in all three rounds. The extra 1.21 GB to download and the higher memory peaks bought too few consistent gains to offer a visual mode.

The trial used headless Chromium 159 and WebGPU on an Apple M5 Pro with 48 GB of memory. Each row covers three passes over the same seven pages, with fresh context per series and pass. The inputs were the numbered Japanese lines in [OpenMantra](../apps/web/src/playground/openmantra-text.json), in the order below. The images stayed on the device.

| Target  | Model and input           | Hit | Conflict | Unmarked | Seconds per page | Download, GB | GPU peak, MiB | Renderer peak, MiB |
| ------- | ------------------------- | --: | -------: | -------: | ---------------: | -----------: | ------------: | -----------------: |
| Spanish | Qwen3 4B, text            |   0 |       11 |       16 |              6.8 |         2.28 |          3974 |               1530 |
| Spanish | Qwen3.5 4B, text          |   0 |       13 |       14 |             11.2 |         3.49 |          5139 |               7067 |
| Spanish | Qwen3.5 4B, text and page |   2 |       11 |       14 |             12.5 |         3.49 |          5928 |               6891 |
| English | Qwen3 4B, text            |   0 |        1 |       17 |              9.5 |         2.28 |          3976 |               1559 |
| English | Qwen3.5 4B, text and page |   3 |        3 |       12 |             13.4 |         3.49 |          5876 |               6911 |

Page time is the median of 21 translation calls, including retries. It excludes model loading, OCR and drawing the numbered markers. Download counts model files and the WebLLM library where applicable. The two memory columns give separate process peaks from macOS `footprint`. They can occur at different times.

The [local translator](../apps/web/tests/README.md#measure-the-local-model) ran through WebLLM at `b599c9a`. [Qwen3.5 4B](https://huggingface.co/onnx-community/Qwen3.5-4B-ONNX-OPT/tree/bb072268d0912bdc5cf4f41c8c6f53a03fd68624) ran through Transformers.js 4.3.2 with q4f16 embeddings and decoder, an fp16 vision encoder, thinking off, temperature 0.3 and repetition penalty 1.05. Both Qwen3.5 runs in Spanish loaded the vision encoder. Adding the page raised median time to first token from 0.66 to 2.47 seconds.

The visual prompt added the page at 1,024 pixels on its long side, with a number at the top of each text box. It asked the model to use the art to identify speakers, listeners and references. Qwen3.5 lacked WebLLM's JSON grammar. The trial stripped Markdown fences and kept valid translations even when the context failed validation. None of the 21 Spanish calls in either Qwen3.5 run supplied a valid context update. Recent translations still carried forward. The two Spanish runs with Qwen3.5 isolate the effect of adding the numbered page and its instructions.

##### Lines scored

Line numbers start at one. Each example shows a reading supported by the panel. Spanish has nine checks per pass and English has six. Three lines count in both languages.

| Page                                                                                  | Line | Visual clue and expected reading                              | Spanish                                        | English                    |
| ------------------------------------------------------------------------------------- | ---: | ------------------------------------------------------------- | ---------------------------------------------- | -------------------------- |
| [Balloon Dream 007](../apps/web/public/samples/ja/variant-balloon_dream-007-half.jpg) |    7 | Aikawa thinks about Mizuki as she smiles at him.              | ¿Qué le pasa a esta chica?                     | What's with her?           |
| [Balloon Dream 009](../apps/web/public/samples/ja/openmantra-balloon_dream-009.jpg)   |    3 | Mizuki struggles with the balloon. Aikawa means her.          | Esta chica es tonta.                           | She's an idiot.            |
| Balloon Dream 009                                                                     |    5 | Aikawa addresses the girl staring at him.                     | ¿Por qué estás tan sorprendida?                |                            |
| [Boureisougi 004](../apps/web/public/samples/ja/openmantra-boureisougi-004.jpg)       |    8 | Suzume, the young woman in the sweater, describes herself.    | Soy una estudiante de maquillaje.              |                            |
| [Boureisougi 018](../apps/web/public/samples/ja/openmantra-boureisougi-018.jpg)       |    1 | The driver addresses Suzume in the passenger seat.            | Todavía eres una niña.                         |                            |
| Boureisougi 018                                                                       |    2 | Suzume recalls the words of her sister at the wheel.          |                                                | She told me that.          |
| [Boureisougi 026](../apps/web/public/samples/ja/openmantra-boureisougi-026.jpg)       |    4 | Suzume stands behind her sister and describes her own work.   | Estoy segura de que me quedó bien.             |                            |
| [Rasetugari 039](../apps/web/public/samples/ja/openmantra-rasetugari-039.jpg)         |    2 | Kureha, the woman with pointed ears, refuses to stay down.    | ¿Cómo voy a quedarme tirada por un solo golpe? |                            |
| Rasetugari 039                                                                        |    4 | Smoke rises from Kureha's side. She closed her own wound.     |                                                | She cauterized it?!        |
| Rasetugari 039                                                                        |    9 | The demon notices the young man it possesses waking up.       |                                                | He's coming to his senses. |
| [Rasetugari 050](../apps/web/public/samples/ja/openmantra-rasetugari-050.jpg)         |    1 | Hiroya addresses Kureha on his back.                          | ¡Cómo pesas!                                   | You're heavy.              |
| Rasetugari 050                                                                        |    3 | Hiroya, the young man carrying her, describes his exhaustion. | Estoy agotado.                                 |                            |

The scorer matched words in each line. A conflicting marker took precedence over a hit, such as "niño" instead of "niña". Unmarked means neither list matched. It includes neutral wording, missed synonyms and even an English answer on Boureisougi 004 in Spanish. On Rasetugari 039, line 9, the check looked for masculine or feminine third-person pronouns, so "I'm" counted as unmarked. A marker can also attach to the wrong noun. The Spanish baseline called a plan stupid on Balloon Dream 009, and the scorer counted the masculine adjective as a conflict. They cannot establish overall translation accuracy.

</details>

#### Gemini Nano with recent dialogue

Nano uses up to two previous pages of dialogue.

<details>
<summary>Method and results</summary>

On Tojime no Siora 010, line 2, a father painted his daughter before losing his sight. In three paired runs, Gemini Nano wrote "mi hija" three times with page 010 alone and "su hija" three times with the preceding dialogue. The comparison used Boureisougi 017–018 and Tojime 009–011. The history did not fix Suzume’s gender on Boureisougi 018. The extension offers this mode as an option and keeps the faster per-bubble translator as the default.

The test used [OpenMantra’s reference Japanese text](../apps/web/src/playground/openmantra-text.json), without detection, OCR or lettering. In the first 15-page Spanish run, grouping and numbering the texts for the [Translator API](https://developer.chrome.com/docs/ai/translator-api) lost at least one boundary on 14 pages. Even pairs failed on six pages. With the Prompt API and no history, Nano left Japanese in 14 of 185 outputs. In a separate two-step trial, asking Nano for notes on the artwork first produced six complete answers on seven pages and sometimes invented relationships. On Rasetugari 050 it made Hiroya feminine. The extension sends Nano text only.

The final run used Chrome 159 on an Apple M5 Pro with 48 GB of memory. Chrome already had the model (3.98 GiB of weights) and both language packs. Each mode translated 198 texts on 16 pages per language. The times include fallback. The same machine ran other tests during part of the run.

| Target  | Chrome median per page | Nano mode median per page | Pages translated by Nano | Pages retried with Chrome |
| ------- | ---------------------: | ------------------------: | -----------------------: | ------------------------: |
| Spanish |                  54 ms |                  3,361 ms |                       14 |                         2 |
| English |                  28 ms |                  3,557 ms |                       15 |                         1 |

The retry matched the standalone Chrome translation on every line of Rasetugari 039 and Balloon Dream 014 in Spanish and Boureisougi 026 in English. These counts measure usable response format. They do not measure accuracy. Nano recovered the makeup student on Boureisougi 004 in both languages, but reversed the sister’s offer to pay on Boureisougi 017 in Spanish. In English it attributed the loss of sight to the daughter.

To repeat, translate each series in the order below with Chrome and then with `prepareNano`. Use each page number as the chapter in the page URL so gaps clear the two-page history. Use a fresh history for each language. Balloon Dream 008 joins the original 15 pages to connect 007 and 009. Time the whole page request and count calls to Chrome’s `Translator.translate` during the Nano pass.

- Balloon Dream 007, 008, 009
- Boureisougi 004, 011, 017, 018, 026
- Rasetugari 039, 050
- Balloon Dream 014
- Tencho Isoro 020
- Tojime no Siora 004, 009, 010, 011

An offscreen test deliberately put two different series under one URL. Nano answered in English on one page requested in Spanish. When Chrome’s [language detector](https://developer.chrome.com/docs/ai/language-detection) is already installed, Yomi checks the whole answer. It rejects the other supported language at confidence 0.6 or higher and skips text shorter than 80 characters to avoid judging brief replies. The check caught that page (confidence 0.67) and rejected none of the other five offscreen results or the 64 benchmark outputs. Testing all 70 separately took 0.37 ms per result at the median, outside the translation times above.

</details>

#### Bubbles as the local model writes them

Streaming lets readers start before the whole page finishes.

<details>
<summary>Method and results</summary>

Issue #48 streams the answer of the local model, and the reader draws each bubble once its translation and its cleaned patches are ready. Every run below used headless Chromium 159 with WebGPU on the Apple M5 Pro.

The [local translation benchmark](../apps/web/tests/README.md#measure-the-local-model) ran three rounds on main, three on the change, and then three more on main. A page's time is the median of its three rounds. The six pages without a refresh are summed. Times are in seconds.

| Run              | Median round | Six pages without a refresh | First translation, median |
| ---------------- | -----------: | --------------------------: | ------------------------: |
| main, first run  |         77.4 |                        42.2 |                           |
| Change           |         65.5 |                        38.5 |                      1.57 |
| main, second run |         66.9 |                        39.0 |                           |

The first translation arrived after 1.24 to 2.54 s on pages without a context refresh. On refresh pages Qwen wrote the summary and glossary after the dialogue.

The [translation benchmark](../apps/web/tests/README.md#measure-translation-latency) ran once on main and once on the change, with Qwen3 4B. The first bubble is the time from submission until the job sends the reader its first translated and cleaned bubble. On main, the reader draws nothing before the total. Times are in seconds.

| Fixture                            | State | Total, main | Total, change | First bubble, change |
| ---------------------------------- | ----- | ----------: | ------------: | -------------------: |
| Tojime 004                         | Cold  |       19.47 |         19.03 |                 6.83 |
| Tojime 004                         | Warm  |       13.27 |         12.76 |                 2.59 |
| Tojime 007                         | Warm  |       10.22 |          9.24 |                 3.16 |
| Balloon Dream 009                  | Warm  |       13.94 |         13.05 |                 2.84 |
| Tencho Isoro 020 (JPEG quality 12) | Warm  |       10.36 |         10.77 |                 2.02 |
| Tojime 009–011 (strip)             | Warm  |       19.07 |         18.90 |                 6.20 |

</details>

#### Text removal

A mask lets Yomi repair plain backgrounds without calling an inpainting model for every box.

<details>
<summary>Method and results</summary>

The same setup as the cached decoder: headless Chromium 159, WebGPU, WASM on one thread and the stand-in translator. The inpainting model was MI-GAN until [Leftovers of the text mask](#leftovers-of-the-text-mask) replaced it, so the measurements before that section are of MI-GAN. Each MI-GAN run took about 70 ms on WebGPU, and less than 1 ms of each box goes to the mask, the fill and the input and output copies. Nothing in MI-GAN itself made it faster:

| Candidate                                                      | Result                                                                                                                                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Batch the crops                                                | The generator takes 53, 113, about 300 and about 700 ms for batches of 1, 2, 4 and 8. The graph also crops around the union of the batch's masks, so the patches change. |
| Run the graph's preprocessing on the CPU (`forceCpuNodeNames`) | 82 to 98 ms per crop against 72 ms, with one thread and with four.                                                                                                       |
| WebGPU options `preferredLayout: 'NHWC'` and `validationMode`  | No change beyond the noise.                                                                                                                                              |
| Two sessions at once                                           | The page hangs: ONNX Runtime's asyncify build cannot interleave two runs.                                                                                                |
| I/O binding                                                    | The inputs and outputs are small `uint8` crops. The copies between GPU and CPU happen inside the graph, so binding cannot remove them.                                   |

Text mask removes the runs instead. Across the six passes of the translation benchmark, MI-GAN ran 9 times instead of 95. Times are `yomi:clean` and the job total, in seconds; text mask is the mean of two runs.

| Fixture                            | State | Clean, standard | Clean, text mask | Total, standard | Total, text mask |
| ---------------------------------- | ----- | --------------: | ---------------: | --------------: | ---------------: |
| Tojime 004                         | Cold  |            1.29 |             0.37 |            3.28 |             2.21 |
| Tojime 004                         | Warm  |            1.04 |             0.12 |            2.23 |             1.46 |
| Tojime 007                         | Warm  |            1.18 |             0.13 |            2.45 |             1.49 |
| Balloon Dream 009                  | Warm  |            1.06 |             0.38 |            2.40 |             1.81 |
| Tencho Isoro 020 (JPEG quality 12) | Warm  |            0.72 |             0.30 |            1.70 |             1.32 |
| Tojime 009–011 (strip)             | Warm  |            1.96 |             1.28 |            4.66 |             4.13 |

The six passes took 16.7 s with standard and 12.4 s with text mask. On six more playground pages, with a cold pass on the first, `yomi:clean` fell from 7.2 to 2.9 s in total. Pepper&Carrot's page, with two text boxes over artwork, was the exception: 46 ms slower, the cost of the segmentation run.

With WebGPU, the whole warm `yomi:clean` of Tojime 004, segmentation included, took 0.12 s. Without WebGPU, the text mask takes 0.69 s per page on 4 WASM threads, so it runs on WebGPU when available, like the inpainting model.

Text mask then became the only method, after both methods cleaned all 46 Japanese playground pages, 591 text boxes (580 since the detector stopped reporting the same text twice), in Google Chrome 158 on the Apple M5 Pro, cross-origin isolated with 4 WASM threads. Chrome's translator wrote Spanish over each cleaned page. Times are the sum of the warm `yomi:clean` of the 46 pages; each method ran on its own, except standard on WASM, which ran in one pass with an earlier text mask, one method after the other on each page.

| Backend | Clean, standard | Clean, text mask | MI-GAN runs, standard | MI-GAN runs, text mask |
| ------- | --------------: | ---------------: | --------------------: | ---------------------: |
| WebGPU  |          36.0 s |           10.8 s |                   475 |                     40 |
| WASM    |         136.4 s |           51.6 s |                   475 |                     40 |

Text mask needed MI-GAN on 17 pages and standard on 45. The median page took 0.15 s with text mask and 0.75 s with standard on WebGPU, and 0.73 s and 2.86 s on WASM. The strip is text mask's slowest page: 1.2 s on WebGPU and 6.3 s on WASM. Peak GPU buffer memory over the run, counted by wrapping `GPUDevice.createBuffer` and `GPUBuffer.destroy`, was 2,057 MB with standard and 2,182 MB with text mask: 125 MB more for the second session.

Visual checks found missed strokes, JPEG halos, and flat patches over shaded artwork. The next experiment addresses those artifacts.

</details>

#### Leftovers of the text mask

AOT-GAN replaced MI-GAN for text over artwork.

<details>
<summary>Method and results</summary>

Issue #66 looked for the cause of each flaw listed above and tried the cheapest fix first. Every run read the 46 Japanese playground pages in Google Chrome on the Apple M5 Pro, cross-origin isolated with 4 WASM threads, and alternated main and the candidate on each page in one session. Times are the sum of the warm `yomi:clean` of the pages. Every cleaned page was compared with the original and with main, zoomed into each flawed text box.

JPEG ringing left gray patches. MI-GAN sometimes invented detail. Missed letters and tight detector boxes survived cleanup. Each row compares consecutive candidates within one run.

| Option                                                                | Sum on WebGPU, before and after | Result                                                                                                   |
| --------------------------------------------------------------------- | ------------------------------: | -------------------------------------------------------------------------------------------------------- |
| Recover stroke components that lie inside the text box                |                  12.4 s, 12.1 s | Dropped. The zoomed comparison showed residues.                                                          |
| Grow the mask over pixels that differ from the band, 2 or 3 dilations |          12.4 s, 12.3 to 12.9 s | Dropped as unbounded. The kept version limits the growth by deviation, reach and nearby artwork strokes. |
| Paint from pixels within 8 or 12 levels of the band                   |          12.7 s, 12.4 to 12.5 s | Dropped: not fewer flaws than the kept version.                                                          |
| Give MI-GAN the letter mask instead of every stroke                   |                  11.1 s, 10.7 s | Dropped. It keeps more artwork, but leaves specks of letters where the text mask under-marks them.       |
| Read the band only inside the bubble, with AOT-GAN                    |             9.3 s, 9.1 to 9.2 s | Dropped: not fewer flaws than the full band.                                                             |
| Run the text mask on each inpainting crop                             |                                 | Dropped for its download cost.                                                                           |
| `mayocream/lama-manga-onnx` instead of MI-GAN                         |                                 | Dropped: 198 MB, 7 times the size of MI-GAN.                                                             |
| AOT-GAN (`ogkalu/aot-inpainting`, GPL-3.0) instead of MI-GAN          |                   11.1 s, 9.6 s | Kept. It drew no face where MI-GAN did, and it is faster on WebGPU.                                      |
| Repaint the compression noise on a flat band, with AOT-GAN            |                   9.6 s, 10.1 s | Kept. It removes the gray patches on the page at JPEG quality 12 and lessens them on the scan.           |

The shipped version is AOT-GAN and the repaint of compression noise, with a crop margin of 32 pixels around the strokes. A wider margin cost more on WASM, where AOT-GAN's time follows the crop's area:

| Crop margin                         |  32 px |  48 px |  64 px | MI-GAN, main |
| ----------------------------------- | -----: | -----: | -----: | -----------: |
| Sum of `yomi:clean`, WASM, one pass | 61.8 s | 64.4 s | 66.9 s |       67.6 s |

The final comparison alternated main and the shipped version for five rounds. On the 45 pages with text, the median round of `yomi:clean` took 12.0 s on main and 10.2 s on the shipped version with WebGPU, and 65.9 s and 61.1 s with WASM. The page with no text is left out, because the replica of main that the run used segments it. The inpainter reads its crops from the page buffer, as the trial of that change in the table above did, and its cost follows the crop's area, so a very large text box over artwork costs more than with MI-GAN. [The largest crops](#the-largest-crops) measures that cost and caps it. The first translation downloads the same 163 MB with WebGPU and 193 MB without, and a page with text over artwork downloads 23 MB instead of 28 MB.

AOT-GAN's single-crop times, from three runs of one session, are in [Each model runs on its fastest backend](#each-model-runs-on-its-fastest-backend). The sizes are the tensors the benchmark fed to each session. The shipped code gives AOT-GAN at least 72 pixels a side, because `onnxruntime` on the CPU rejects a smaller side with a reflection padding error, so the 64 × 128 input is smaller than anything the shipped code runs. On WebGPU, a 64 × 128 input took 18 ms with AOT-GAN and 88 ms with MI-GAN, and a 120 × 300 input 41 and 99 ms. On WASM, the 64 × 128 input took 166 and 323 ms, and the 120 × 300 input 418 and 350 ms: AOT-GAN is slower on a large crop there.

The flaws that remain:

- The dash on the scan. The text mask does not mark it.
- The outline gap and the `○` tail on `ppc-literacy03`.
- A regression on `ppc-literacy03`. AOT-GAN fills the green `SMS` label of the phone with gray dither where main kept the green. The translation covers most of it.
- The dot on Tojime 004. The detector's box is too tight, which is the detector's matter (#69).
- Boxes that the detector places over a photo, a sheet of paper or an icon. Main and the shipped version both erase them.

</details>

#### The largest crops

Limiting the input area bounds the cost of restoring large text.

<details>
<summary>Method and results</summary>

AOT-GAN's time and memory grow with the crop's area. These square crops ran in headless Chromium 159 on the Apple M5 Pro, each size in a fresh page, and the times are the median of the runs after the first. GPU memory is the peak of live buffers, counted by wrapping `GPUDevice.createBuffer` and `GPUBuffer.destroy`. WASM memory is the size of ONNX Runtime's WebAssembly memory, which never shrinks.

| Crop          |   WebGPU | GPU memory | WASM, 4 threads | WASM, 1 thread | WASM memory |
| ------------- | -------: | ---------: | --------------: | -------------: | ----------: |
| 256 × 256     |    26 ms |     156 MB |          294 ms |       1,106 ms |      116 MB |
| 512 × 512     |    96 ms |     643 MB |        1,205 ms |       4,554 ms |      305 MB |
| 768 × 768     |   292 ms |   1,685 MB |        3,476 ms |       8,534 ms |      619 MB |
| 1,024 × 1,024 |   429 ms |   2,245 MB |        5,044 ms |      15,001 ms |    1,038 MB |
| 2,048 × 2,048 | 1,853 ms |   7,800 MB |       20,085 ms |      62,368 ms |    3,531 MB |

At 2,048 × 2,048, WASM holds 3.5 GB, close to the 4 GB that 32-bit WebAssembly can address.

Real pages need far smaller crops. The largest AOT-GAN input was 496 × 104 on the 46 Japanese playground pages, and 240 × 1,064 on 49 pages of _Mahou Shoujo holoWitches!_ from its official free reader, at 1,000 × 1,532: a shout over speed lines. On 36 Japanese pages of _Pepper&Carrot_ episodes 6, 29, 31 and 33 at the 2,481 × 3,503 of its `hi-res` edition, it was 1,168 × 536, a sound effect over color art. Five of the _holoWitches!_ pages scaled up 2 times reached 568 × 1,544.

Yomi caps the area at 512 × 512 pixels, the size MI-GAN ran every crop at. It caps the area and not the longer side, because time and memory follow the area: the 240 × 1,064 shout costs about as much as a 505 × 505 square. A larger crop is averaged down to the limit, and a scaled pixel is a hole when any letter falls in it, so no letter shows through the fill. The fill is scaled back up with bilinear interpolation and written only over the letters. Every crop of the 95 pages at the playground's and the official reader's size is under the limit, and those pages keep the same patches, byte for byte. manga-image-translator and BallonsTranslator scale an image down the same way when its longer side passes 2,048 pixels, but they run PyTorch on a desktop GPU or CPU. [manga-image-translator's `inpainting_lama_mpe.py`](https://github.com/zyddnys/manga-image-translator/blob/main/manga_translator/inpainting/inpainting_lama_mpe.py) · [BallonsTranslator's `inpaint_default.py`](https://github.com/dmMaze/BallonsTranslator/blob/master/ballontranslator/modules/inpaint/inpaint_default.py)

The six pages whose crops pass the limit, the five scaled-up _holoWitches!_ pages and one _Pepper&Carrot_ page, cleaned faster and with less memory:

| Six pages                         | No limit | 512 × 512 |
| --------------------------------- | -------: | --------: |
| `yomi:clean`, WebGPU              |    9.6 s |     4.5 s |
| Peak GPU memory, every model      | 3,094 MB |  1,252 MB |
| `yomi:clean`, WASM with 4 threads |   37.0 s |    22.1 s |
| WASM memory, every model          | 1,203 MB |    669 MB |

Compared by eye, neither fill wins everywhere. On the black-and-white pages, the scaled fills continue more of the speed lines and of a face, where the full-size fills leave wide white areas. On the color page, the scaled fill has the same shapes but is softer: it loses the paper texture and the fine edges that the full-size fill keeps. A limit of 768 × 768 looked like no limit.

The _Pepper&Carrot_ pages also crashed the fill. It passed every pixel of a ring to `Array.prototype.push` as separate arguments, and a ring with more pixels than V8 accepts as arguments threw `RangeError`, so page 10 of episode 6 failed to clean. The fill now appends the pixels one by one.

</details>

#### Downloads of the first translation

Downloading the shared models together reduces idle time.

<details>
<summary>Method and results</summary>

Each model used to download when its stage first ran, one file after another. The network then sat idle while the detector loaded and ran, and while manga-ocr loaded and read. Each run below opened the playground in a new Google Chrome 158 profile with WebGPU, on the Apple M5 Pro, and timed the press of **Translate** on Tojime 004 until the **Original** button appeared. A stand-in for Chrome's translator answered at once, so the time is the models' download and work. The fast connection is the direct one, where one file downloads at about 100 Mbit/s. The throttled one goes through a local proxy that limits all connections together to 20 Mbit/s and adds 40 ms to each connection's setup. Times are medians; "idle" is the time no model request was open.

| Order                                                         | Fast runs |   Fast | Idle, fast | Throttled runs | Throttled |
| ------------------------------------------------------------- | --------: | -----: | ---------: | -------------: | --------: |
| Each model when its stage starts, one file at a time (before) |         4 | 13.2 s |      2.8 s |              2 |    69.8 s |
| Each model when its stage starts, its files at once           |         4 | 12.4 s |      2.8 s |              2 |    69.0 s |
| The next model as soon as the previous one has downloaded     |         4 | 11.7 s |      0.8 s |              2 |    68.5 s |
| Every model a page needs at once, one file at a time          |         8 | 10.7 s |      1.5 s |              2 |    68.0 s |
| Every model a page needs at once, its files at once           |         4 |  9.4 s |      0.7 s |              2 |    67.3 s |
| The same, at most six files of a model at once (shipped)      |         4 |  9.9 s |      0.7 s |              2 |    66.7 s |

Start up to six files per required model. Show combined progress and count files already on disk. Keep AOT-GAN on demand. Only 17 of 46 pages needed it. At 20 Mbit/s the 163 MB download alone takes 65.2 s.

- **Memory.** A file stays in memory until it is verified and stored. With every file a page needs at once, that is up to the whole 163 MB with WebGPU and 193 MB without, where one file at a time held at most 66 and 87 MB. A model fetches at most six files at once, so the local model's 77 files hold at most 354 MB, where one at a time held 194 MB.

</details>

#### Page scheduling

The reader checks the viewport after each job. It prefers visible pages, then the nearest below, then above. [#51](https://github.com/salasebas/yomi/issues/51) tracks reading ahead.

<details>
<summary>Method and results</summary>

A running job finishes even after a scroll. Manual requests keep the chapter URL. Automatic requests must remain within a 50% vertical margin. Check clipping and pinned bars before choosing the next page.

The [scheduling benchmark](../apps/web/tests/README.md#measure-page-scheduling) jumps from page 1 to page 5. Times in seconds end when the overlay aligns with page 5. The last column measures the additional wait for page 6.

| Translator      | Queue         | Scroll to page 5 | Click page 5 | Page 5 to 6 |
| --------------- | ------------- | ---------------: | -----------: | ----------: |
| Chrome stand-in | Original      |           4.94 s |       3.70 s |      1.11 s |
| Chrome stand-in | Visible first |           2.48 s |       2.50 s |      1.11 s |
| Qwen3 4B        | Original      |          38.53 s |      30.39 s |      8.55 s |
| Qwen3 4B        | Visible first |          19.58 s |      20.10 s |      8.34 s |

Both translators finished pages 1, 2, 4, 5, 6 before the change and 1, 5, 6, 4 after it on scroll. Page 2 left the margin before its turn. Clicks changed from 1, 2, 5 to 1, 5, 2.

The comparison used the reader from `b245fd6` and the updated reader in headless Chromium 159 on an Apple M5 Pro with WebGPU and single-threaded WASM. Chrome for Testing cannot download language packs. Its stand-in waits 148 ms for a session and 8 ms per bubble, based on the Chrome translation benchmark. The table reports medians of three rounds for the stand-in. Qwen ran once per version with fresh series context for each scenario. Treat its timings as individual observations.

An earlier extension build with four WASM threads confirmed the same page order with the stand-in. The median wait on scroll fell from 3.13 to 1.38 s, and on click from 2.41 to 1.58 s. Each version ran six rounds per case. Five scroll samples already showed page 5 as complete before the jump, so the comparison excludes four original and one updated sample.

In this Qwen run, the next page had 0.99 to 1.46 s of work before translation. Reading ahead could waste that work on skipped pages. Chrome already overlaps ONNX cleanup with translation. Measure memory and visible latency before changing the queue.

</details>

#### What to optimize

- **Text removal.** The strip's segmentation and its remaining AOT-GAN runs take most of `yomi:clean`. Without WebGPU, the segmentation takes most of the 51.6 s: the 28 pages with text that needed no inpainting took 21.0 s, a median of 0.72 s each. [ONNX Runtime Web performance diagnosis](https://onnxruntime.ai/docs/tutorials/web/performance-diagnosis.html)
- **manga-ocr.** Without WebGPU, the int8 encoder on WASM takes most of the 122 s that 46 pages need. With WebGPU, the encoder output reaches `cross_kv` through CPU memory, and keeping it on the GPU would save a copy per batch. [ONNX Runtime Web I/O binding](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html#keep-tensor-data-on-gpu-io-binding)
- **Qwen3 4B.** Measure each change with the [local translation benchmark](../apps/web/tests/README.md#measure-the-local-model), and check that names stay consistent and every translation maps to its source bubble. WebLLM 0.2.89 keeps its KV cache only when a request extends the previous conversation exactly. [WebLLM request preparation](https://github.com/mlc-ai/web-llm/blob/v0.2.89/src/engine.ts#L1630-L1657) · [WebLLM completion metrics](https://github.com/mlc-ai/web-llm/blob/v0.2.89/src/engine.ts#L1112-L1160)
- **Image work and rendering.** Trace image fetch and decode, mask creation, PNG encoding and decoding, and the font load and canvas draw in the reader. Moving image work to a worker also adds transfer overhead. Keep the time to the first bubble, which both benchmarks report, separate from the time to the full overlay. [Chrome Performance panel](https://developer.chrome.com/docs/devtools/performance/reference) · [Transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects)

Run one experiment at a time. Compare repeated runs on the same hardware and check output against the fixtures. For changes that increase concurrency, record peak ONNX and xgrammar WASM heap sizes and GPU memory in the extension. The JavaScript heap does not capture those allocations. The xgrammar limit described above is 2 GB. Compare GPU use against the unchanged run and check for device loss on lower-memory hardware.

## Open decisions

- [Measure resource use](https://github.com/salasebas/yomi/issues/101) before deciding on [concurrent images](https://github.com/salasebas/yomi/issues/102).

- Whether to offer Qwen3 8B instead of Qwen3 4B. Both get many bubbles wrong.
- Detecting the source language automatically, once #4 adds a second one.
