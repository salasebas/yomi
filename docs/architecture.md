# Architecture

Yomi translates manga, manhwa and manhua images in place on any website, on the user's device. Version 1 reads Japanese, Korean and Chinese and writes English and Spanish, in Chrome and other Chromium browsers.

## Principles

1. **Images never leave the device.** Detection, OCR, text removal and rendering always run locally.
2. **No backend.** The extension downloads model weights, and sends bubble text, never images, only to a translation provider the user configured with their own key.
3. **Lightest method first.** A flat fill before an inpainting model; Chrome's built-in translator before a downloaded LLM.
4. **Download on demand.** A model downloads the first time a stage needs it; an OCR model, the first time its language is read; a local LLM, only when the user picks one.
5. **The engine is separate from the interface.** `packages/engine` knows nothing about the extension, so another shell can reuse it.

## User flow

1. Installing grants access to all sites, so there is no second prompt.
2. Hovering a manga image shows a Translate button. Images smaller than a page, such as icons and avatars, are ignored.
3. Clicking it translates that image. The first time, the models it needs download with visible progress.
4. The translation appears in a layer over the image. The page's `<img>` is never modified, so showing the original only hides the layer.
5. "Translate this site automatically" translates each image as it enters the viewport.
6. Settings hold the source language per site (Japanese by default), the target language, the translator and the downloaded models.

## Pipeline

One image goes through these steps in order. Steps 4 and 5 are independent and run in parallel.

| Step         | In → out                                       | How                                                                                                                                                           |
| ------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Fetch     | image URL → bitmap                             | The offscreen document fetches the URL with the extension's host permission.                                                                                  |
| 1. Detect    | bitmap → text and bubble boxes                 | RT-DETR detector.                                                                                                                                             |
| 2. Mask      | text boxes → text pixel mask                   | The dark pixels inside each text box.                                                                                                                         |
| 3. Read      | text box crops → source text, in reading order | OCR model of the source language. Manga reads right to left, then top to bottom.                                                                              |
| 4. Translate | all text of the page → translations            | The chosen translator. An LLM gets the whole page in one request with a JSON schema, plus the series context: a short summary, a glossary and the last pages. |
| 5. Remove    | mask → cleaned patches                         | A flat fill when the ring around the text is one color, which covers most bubbles. Otherwise the inpainting model.                                            |
| 6. Render    | patches + translations → overlay               | A canvas in the overlay. The font size steps down until the text fits its box, with a white outline.                                                          |

## Where each part runs

| Context            | Does                                                                                                           |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| Content script     | Finds manga images, shows the button, observes the viewport and renders the overlay inside a shadow root.      |
| Service worker     | Routes messages and creates the offscreen document. Chrome stops it after 30 s idle, so it never runs a model. |
| Offscreen document | Steps 0 to 5: fetching, every model, the Translator API and provider requests. It has no lifetime limit.       |
| Options page       | Onboarding, settings, API keys and the model manager.                                                          |

The content script sends the image URL, never pixels: a content script cannot read a cross-origin image, because the canvas becomes tainted.

## Models

Each weight file is pinned to a Hugging Face commit and checked against its SHA-256 before use.

| Stage   | Model                                                              | License    | Size   | Runtime          |
| ------- | ------------------------------------------------------------------ | ---------- | ------ | ---------------- |
| Detect  | `ogkalu/comic-text-and-bubble-detector`, `detector-v4-s_int8.onnx` | Apache-2.0 | 11 MB  | ONNX Runtime Web |
| Read ja | `onnx-community/manga-ocr-base-ONNX`, q8                           | Apache-2.0 | 111 MB | Transformers.js  |
| Read zh | `PaddlePaddle/PP-OCRv5_mobile_rec_onnx`                            | Apache-2.0 | 16 MB  | ONNX Runtime Web |
| Read ko | `PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx`                     | Apache-2.0 | 13 MB  | ONNX Runtime Web |
| Remove  | `andraniksargsyan/migan`, `migan_pipeline_v2.onnx`                 | MIT        | 27 MB  | ONNX Runtime Web |

ONNX models run on WebGPU with a WASM fallback. Transformers.js is used only for manga-ocr, whose decoder generates token by token; it shares the project's `onnxruntime-web` version so the extension bundles one copy.

The user picks one translator:

| Translator       | Runs on                                          | Notes                                                                                                    |
| ---------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Chrome (default) | Chrome's built-in Translator API                 | On-device, no download of ours, desktop Chrome only. Translates each bubble alone, without page context. |
| Local model      | WebLLM on WebGPU                                 | The user chooses a model from a list and downloads it on click (several GB). Not offered without WebGPU. |
| Your API key     | AI SDK: Gemini or any OpenAI-compatible endpoint | Sends bubble text only. Covers OpenAI, OpenRouter and local servers such as Ollama or LM Studio.         |

Where the Translator API is missing, the first translation asks the user to choose one of the other two. The local model and the API key paths share one prompt and one output schema; WebLLM is called directly through its OpenAI-shaped API.

## Storage

| Store                  | Holds                                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| Cache API              | ONNX weights, keyed by their pinned URL. WebLLM keeps its own weights in its cache.                           |
| IndexedDB              | Results per image URL and target language (boxes, source text, translations; no images), and series contexts. |
| `chrome.storage.local` | Settings and API keys. Never `storage.sync`.                                                                  |

The `unlimitedStorage` permission exempts all of it from quota and eviction. A missing or corrupt model downloads again.

## Manifest V3 rules

- Chrome treats JavaScript and WASM fetched at runtime as remote code, which is forbidden; data is allowed. Bundle every `.wasm` and `.mjs` file: ONNX Runtime's, and the WebLLM model library of each listed model, which WebLLM otherwise downloads from GitHub. Only weights download at runtime.
- Extension pages need `'wasm-unsafe-eval'` in `script-src` to run WASM.
- The `<all_urls>` host permission needs a justification in the Web Store listing: reading manga images from any site and their CDNs.

## Repository layout

| Path                     | Role                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/extension`         | WXT + Svelte. The extension, the product.                                                                                                   |
| `apps/web`               | Astro landing page.                                                                                                                         |
| `packages/engine`        | Framework-free TypeScript. One folder per stage under `src/`: `detection`, `ocr`, `translation`, `inpainting`, `rendering`, plus `storage`. |
| `packages/theme`         | Framework-free CSS tokens shared by every UI package.                                                                                       |
| `packages/svelte-ui`     | shadcn-svelte components and their `limits.json`.                                                                                           |
| `packages/eslint-plugin` | Design-system lint rules, including `component-limits`.                                                                                     |

A stage moves to its own package only when it gets a second consumer or dependencies the other stages must not load.

## Open decisions

Measure each before building on it:

- WebGPU and the Translator API inside the offscreen document.
- MI-GAN against `mayocream/lama-manga-onnx` (198 MB, trained on manga) on about 20 real pages.
- Whether the dark-pixel mask is good enough over artwork, or `comic-text-detector` (GPL-3.0, pixel mask) is needed.
- The local LLM list: ja, ko and zh to Spanish quality on real pages. Qwen3-4B (3.4 GB) is the first candidate.
- How to identify a series for its context: per-site rules, or the page URL without the chapter.
- Detecting the source language automatically instead of a per-site setting.
