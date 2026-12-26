# Architecture

Yomi translates manga images in place on any website, on the user's device. Version 1 reads Japanese and writes English and Spanish, in Chrome and other Chromium browsers. Korean and Chinese come next ([#4](https://github.com/salasebas/yomi/issues/4)).

## Principles

1. **Images never leave the device.** Detection, OCR, text removal and rendering always run locally.
2. **No backend.** The only network traffic is downloading model weights and, when the user picks the API key translator, sending page text and series context, never images, to the provider the user configured.
3. **Lightest method first.** A fill from the surrounding color before an inpainting model; Chrome's built-in translator before a downloaded LLM.
4. **Download on demand.** A translation starts downloading the models every page with text needs, all at once: the detector, manga-ocr and the text mask. AOT-GAN downloads the first time a box needs it; a local LLM, only when the user picks one. See [Downloads of the first translation](#downloads-of-the-first-translation).
5. **The engine is separate from the interface.** `packages/engine` knows nothing about the extension, so another shell can reuse it.

## User flow

1. Installing grants access to all sites, so there is no second prompt. The options page opens with a short welcome that stays until the user dismisses it.
2. Hovering a manga image shows a **Translate** button. Images smaller than a page, such as icons and avatars, are ignored: the image must be at least 300 pixels on its short side and shown at least 200 pixels. On an image shown narrower than 400 pixels, the buttons show only their icons, and a job shows only its spinner, or its percentage while a model downloads. Once it is translated, **Add a term**, **Download** and **Retranslate** move into a **More actions** menu, without the ones turned off in the options page. The buttons stay in the image's top-right corner, go under any header, filter bar or footer the site keeps in place over the image, and hide while the pointer is on that bar. The options page and the playground can turn the buttons off; the progress and the error of a job still show.
3. Clicking it translates that image. The first time, the models it needs download, and the button shows the percentage. The rest of the job reads **Translating**, or **Waiting** while another image goes first; the exact step, such as **Finding text**, is its tooltip and its name for screen readers. Right-clicking any image offers the same actions: **Translate image**, then **Retranslate** and **Show original** once it is translated.
4. The translation appears in a layer over the image. With the local model, each bubble appears as soon as the model has translated it, while the model writes the rest of the page. The page's `<img>` is never modified, so **Original** only hides the layer.
5. **Download**, next to **Original**, saves the translated image as a PNG at the image's full resolution. Right-clicking a translated image offers it as **Download translated image**, and also **Download all translated images**: one ZIP with every translated image of the page, numbered in reading order. The image that was right-clicked shows the ZIP's progress, and which page failed if one could not be drawn. See [Downloads draw the overlay again](#downloads-draw-the-overlay-again).
6. For a canvas, a CSS background or a blocked image, choose **Select area** in the popup or press `Alt+Shift+Y`. Drag a box over the page. Yomi draws the translation over the selected area. Where the area covers an image or an older area that is already translated, only the newer translation shows. Press `Alt+Shift+L` or choose **Retranslate** to capture the visible part of the same area again.
7. Holding Shift shows the original of the image or area under the pointer, and letting go shows the translation again.
8. Keyboard shortcuts come through Chrome's `commands`: `Alt+Shift+M` translates the image under the pointer, `Alt+Shift+Y` selects an area, `Alt+Shift+L` translates the last area again, and `Alt+Shift+O` switches every translation between its original and back. Translating the page has a command without a default key, because Chrome refuses to load an extension that suggests more than four. The letters avoid the `Alt+Shift` shortcuts Chrome keeps for itself on Windows and Linux. The user remaps them at `chrome://extensions/shortcuts`. The popup and the options page list them.
9. The popup states the current setup in one sentence: "Japanese into **English** with **Chrome**". Each marked word opens its choices in place. Its **Translate as you scroll** switch translates each image of that site as it nears the viewport. The page on screen goes first, then the page below it. The **Translate this page** button does the same for the open page only, until the user leaves or reloads it. Opening another chapter without a reload counts as leaving, but replacing the address of the same history entry does not, because many sites do that to number the pages of a chapter. While the chosen translator still needs a download or an API key, that step takes the button's place.
10. The popup's **Enable Yomi** switch pauses the extension on every site. Turning it back on resumes the reader without changing its per-site settings.
11. The options page has a sidebar with six sections: **Translation**, **On the page**, **Lettering**, **Shortcuts**, **History** and **Storage**. Each has its own address, such as `options.html#storage`. **Translation** lists the four translators with what each still needs, so the reader can compare them and download one before choosing it. The sidebar shows **Set up** while the chosen translator cannot translate yet. The popup and the options page hold the target language and the translator. The options page also holds the API connection, whether the buttons show over images, whether **Add a term** and **Download** are among them, and whether to translate bubbles only, the [lettering](#lettering), lets readers choose when translations expire, and holds the glossary and translation notes, and lists translation history, the sites that translate as you scroll, the downloaded models and the saved translations. The playground offers the switches for all the buttons and for bubbles only, and the lettering.
12. The popup's **Read a file** opens the files page, which reads a manga volume from the device: a folder of images, a ZIP or CBZ archive, or a PDF. It translates while **Enable Yomi** is off too. See [The files page reads volumes from the device](#the-files-page-reads-volumes-from-the-device).
13. On a translated image, **Add a term** lists the source text of its bubbles. Select a name to fill the term, then save it to translate the image again.

## Pipeline

One image goes through these steps in order. Steps 4 and 5 are independent and run in parallel.

| Step         | In → out                                       | How                                                                                                                                                                                                                                                                                                                                                    |
| ------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0. Fetch     | image URL or selected area → bitmap            | The offscreen document fetches the URL with the extension's host permission. For a selected area, it receives a cropped PNG.                                                                                                                                                                                                                           |
| 1. Detect    | bitmap → text and bubble boxes                 | RT-DETR detector at 640 × 640. An image longer than twice its width, such as a webtoon strip, is split into overlapping tiles. A text the detector reports twice, as `text_bubble` and as `text_free` or as a box inside a larger one, keeps one box: the larger one when it holds the other, otherwise the higher score.                              |
| 2. Mask      | text boxes → text pixel mask                   | Inside each text box, the minority side of Otsu's threshold: dark strokes on a light bubble, light strokes on a dark one. The mask grows to cover anti-aliasing.                                                                                                                                                                                       |
| 3. Read      | text box crops → source text, in reading order | manga-ocr. One encoder run reads up to 16 crops. Manga reads right to left, then top to bottom.                                                                                                                                                                                                                                                        |
| 4. Translate | all text of the page → translations            | The chosen translator. An LLM gets the whole page in one request with a JSON schema, plus the series context: a short summary, a glossary and the last pages. It streams its answer, one text after another. Chrome's translator and WebLLM use matching glossary terms. WebLLM also uses translation notes.                                           |
| 5. Remove    | mask → cleaned patches                         | A text mask picks the letters among the strokes of step 2. Letters on a plain band take its colors; the rest goes to AOT-GAN. See below.                                                                                                                                                                                                               |
| 6. Render    | patches + translations → overlay               | A canvas in the overlay. A text is drawn once it is translated and its region is cleaned. The font size steps down until the text fits its box, with a white outline. A Latin word breaks only at the smallest size. The lettering settings pick the font, capitals, the smallest size on screen and the outline's width; see [Lettering](#lettering). |

Each step from 1 to 5 records a User Timing measure, `yomi:detect`, `yomi:read`, `yomi:translate` and `yomi:clean`, in the offscreen document's **Performance** panel.

**Translate bubbles only** keeps the regions inside a detected bubble and drops the others after step 1. The text outside bubbles, such as sound effects and signs, is not read, translated or removed, so it stays as drawn. A saved page with every region also answers a bubbles-only job, without the regions outside bubbles. A page saved with bubbles only translates again when the setting is off. [Which text bubbles only keeps](#which-text-bubbles-only-keeps) has the measurements behind the rule.

### Text removal starts from a text mask

comic-text-detector marks the text pixels of the whole page in one run. The letters are the strokes of step 2 that it marks, and the other strokes belong to the artwork, such as a bubble outline that crosses the text box. When the band around the letters is close to one color, the letters are painted from that band inward, ring by ring, and then smoothed, so shading or a gradient continues under them. The artwork keeps its pixels. On a band that is one color within 12 levels, the fill also repaints the compression noise around the letters: pixels within two dilations of a letter whose color differs from the band by 7 to 24 levels, unless they touch a stroke the text mask left unmarked. Otherwise AOT-GAN runs on the strokes, grown by the dilation, in a crop that extends 32 pixels past them. Yomi scales a crop of more than 512 × 512 pixels down to that area before AOT-GAN runs, and scales the fill back up to the letters.

Text mask replaced an earlier method that filled the whole text box when the ring around it was one color and sent every other box to MI-GAN. A text box usually holds a piece of its bubble's outline, so its ring is rarely one color: that method filled only 16 of the 111 boxes of the translation benchmark, and text mask fills 102 of them. Those counts predate the duplicate-box fix; the benchmark's six passes now hold 108 boxes. The first inpainting model, MI-GAN, cost about 70 ms per box on WebGPU whatever the box's size, because `migan_pipeline_v2` scales every crop to 512 × 512. AOT-GAN replaced it. Its cost grows with the crop's area until the crop reaches 512 × 512 pixels: about 18 ms for a 64 × 128 input and 96 ms for 512 × 512. [Text removal](#text-removal) compares the methods and the models, and [The largest crops](#the-largest-crops) sets the limit.

### Lettering

The reader letters every translation of a page the same way, from four settings the options page and the playground show over a preview:

- **Font**, chosen for each target language from the fonts that have all of its letters. A page keeps the font of the language it was translated into when the target language changes. The fonts are Comic Neue Bold, the default; Bangers, an all-caps comic face; and Atkinson Hyperlegible Bold, for legibility. Each app bundles the files under `fonts/`, and the reader loads a font from its bytes, so a page's Content Security Policy cannot block it.
- **Capital letters**, off by default.
- **Smallest text**, from 6 to 24 pixels on the screen, 6 by default. The size is on the screen, so a page shown at half its width sets its text at no less than twice as many image pixels. The page's own floor, 1/110 of its width, still applies when it is larger.
- **Outline**: none, thin, medium or thick, a stroke of 0, 12, 22 or 34% of the font size. Medium is the width Yomi always drew.

The preview letters a panel of the manga page made for the store screenshots, without its text, with the same overlay the reader draws on a page.

## Where each part runs

| Context            | Does                                                                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Content script     | Finds manga images, shows the button, lets the reader select an area, observes the viewport and renders the overlay inside a shadow root.                                                        |
| Service worker     | Routes messages, handles the image menu and the shortcuts, captures the visible tab and creates the offscreen document. Chrome stops it after 30 s idle, so it never runs a model.               |
| Offscreen document | Fetches images, runs models and translators, and draws downloads. No lifetime limit.                                                                                                             |
| Popup              | The target language, the translator and when to translate the current site, **Translate this page** or the setup step it needs, **Select area**, the shortcuts and the button to the files page. |
| Options page       | Onboarding, settings, the glossary and translation notes, the shortcuts, sites, the history, the model manager and the saved translations.                                                       |
| Files page         | Opens a volume from the device, shows its pages and runs the reader on them.                                                                                                                     |

Yomi downloads pinned model files in the offscreen document. The popup and Settings connect to it over a port, get a snapshot of active transfers and receive progress updates. Closing either page leaves the transfers running. Stopping a model aborts its active requests for everyone sharing that download. The next download reuses verified files and fetches the missing ones, six at a time. An unfinished file starts over.

Chrome manages Gemini Nano and language packs. When a page opens during a download, it creates a session to join it and shows the progress right away. Recent Chrome versions, checked at 145 and 159, allow this [without a click](https://chromium.googlesource.com/chromium/src/+/refs/tags/145.0.7632.45/third_party/blink/renderer/modules/ai/ai_utils.cc). In versions that need one, such as 138, and after the reader cancels, Yomi shows **Show progress** and checks availability until Chrome reports that the download has finished. A page that joins gets [progress over the bytes left](https://webmachinelearning.github.io/writing-assistance-apis/#create-an-ai-model-object), which starts again at 0, so Yomi saves the last overall progress in `localStorage` and continues from it. Canceling the request aborts the session creation and releases the selectors. [Chrome can continue downloading in the background](https://developer.chrome.com/docs/ai/understand-built-in-model-management).

The content script sends the image URL. Drawing a cross-origin image taints the canvas, so the script cannot read its pixels. A `blob:` URL is the exception. Only the page's origin can read it, so the content script reads the blob and sends it as a `data:` URL.

For a selected area, the content script hides Yomi’s overlays and waits for the next paint. The service worker captures the visible tab with `chrome.tabs.captureVisibleTab`. The content script crops the screenshot to the selection and sends a PNG `data:` URL to the offscreen document. The area is placed as an image is: it follows the element it was selected on, is clipped by the containers that clip that element, and goes under the bars pinned over the page. If a viewer replaces that element to turn the page, the area stays in place. If it is entirely out of view, repeating the capture leaves the previous translation in place.

### Downloads draw the overlay again

A download needs the image's pixels, which the content script cannot read for the reason above, so the offscreen document draws it. The content script sends back the image URL, the translated regions and the cleaned patches as the job returned them. The offscreen document fetches the image again, draws it on a canvas at its full resolution, draws the patches and the lettering over it with the same function the overlay uses, and returns a PNG in 3 MiB chunks so each encoded message fits within Chrome's limit. The lettering is laid out in image pixels, so it wraps and sizes the same as on screen, where the overlay scales its canvas to the displayed image. The content script also sends the lettering settings and the scale the image was last shown at, which turns the smallest size on screen into image pixels. The playground's worker draws downloads the same way.

A ZIP holds the translated images of the page ordered as they appear in the document, the order a reader scrolls through them. Its entries are stored without compression, because PNG is already compressed, and each name starts with its place, padded so that any file list sorts them in reading order. The content script saves both files through a link with the `download` attribute, so the extension needs no `downloads` permission.

The content script and the offscreen document get their code from `packages/reader`. Its `Reader` finds the manga images, shows the buttons and draws the overlay, and hands each job to a `ReaderHost`. In the extension, the host is the port to the offscreen document, where `JobRunner` runs steps 0 to 5. `JobRunner` runs one job at a time, and a page or document holds a single runner: ONNX Runtime has one WASM instance per page, and two runners would run models on it at the same time. The reader chooses the next page when the current job ends. See [Page scheduling](#page-scheduling).

### The files page reads volumes from the device

The files page, `files.html`, opens a folder of images, a ZIP or CBZ archive, or a PDF that the user picks. The file never leaves the device: the page reads the user's file, and its pages reach the offscreen document like a `blob:` image of a site, as `data:` URLs.

| Source      | How it is read                                                                                                                                                                                                                                                                                                                                             |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Folder      | JPEG, PNG, WebP, AVIF, GIF and BMP files, in the order of their paths with numbers compared by value, so `2.jpg` comes before `10.jpg`.                                                                                                                                                                                                                    |
| ZIP and CBZ | [unzipit](https://github.com/greggman/unzipit) 2.1 (MIT, 5 KB gzipped) reads the archive's directory and then each page as the reader reaches it, from the `File` itself, so a large volume is never loaded whole into memory. Same order rule.                                                                                                            |
| PDF         | [PDF.js](https://mozilla.github.io/pdf.js/) 6.5 (Apache-2.0) renders each page as the reader reaches it, 2,048 pixels along its longer side. Its 134 KB gzipped module loads only when a PDF opens. Its worker, image decoders and character maps load from the extension; without the maps, Japanese text in a font the PDF does not embed renders blank. |

A file is recognized by its first bytes, not its name. RAR and CBR archives are not supported. Among ZIP libraries, unzipit was the smallest that reads from a `Blob` without loading it whole: zip.js does the same in 38 KB gzipped, and fflate and JSZip need the whole archive in memory.

The page shows a volume as a long strip, one page or two pages side by side, right to left or left to right; the layout and the direction are settings. It remembers the last page read of each volume, keyed by its name, size and page count. The key **O** switches the pages shown between their originals and translations, also while the local model is still writing one. In the long strip, the pages shown are all those in the viewport, and the page remembered is the one across its middle, or the last one at the end. It opens at the page remembered and stays there until the reader scrolls, and translation starts once the pages in the viewport have their real shapes, so the first of them goes first. A page whose image is damaged says so in its place.

The long strip scrolls the document, not a panel inside it. The files page and the offscreen document are pages of one extension, so Chrome runs both on one thread, and a model can hold it for 200 to 400 ms. The browser scrolls without that thread, but the reader places translations with it, so in a panel they stayed on screen while the pages moved under them. In the document, the browser moves both.

The page number in the bar opens a grid of the volume's pages, with a field to type a number. Each picture is drawn when it is about to show, one at a time, 160 pixels wide.

The tab keeps a copy of what it has open in IndexedDB, in `yomi-open-volumes`, so a reload opens it again at the same page. A `FileSystemFileHandle` would avoid the copy, but Chrome can ask for permission again after a reload. Closing the volume deletes its copy. The key combines the Chrome tab ID with a random value in `sessionStorage`. This keeps duplicate tabs independent. A new selection clears the session key before saving and restores it only after the write succeeds. If storage fails during both save and close, reloading that tab once storage recovers removes the stale copy without reopening it. If the tab closes first, the next reader that can access storage removes the copy. The tab also records the page number in `sessionStorage` so a reload can recover it before the bookmark write finishes. When the files page opens, it checks [open tabs](https://developer.chrome.com/docs/extensions/reference/api/tabs#method-query) and deletes copies from closed tabs.

`Reader` from `packages/reader` translates and draws the pages, as on a site. The files page passes `translateAhead` the pages shown and the next four, up to the first one still loading, so they translate in reading order. Each call replaces the list of the one before. The reader still sends [one job at a time](#page-scheduling): what the user asked for goes first, then the first untranslated page of that list. A page turn therefore waits for one running job at most, and pages the reader skipped are never queued.

The page keeps the images of the pages shown, of six before them and of nine after. It frees the rest, so a long volume does not fill the memory; a PDF page is a PNG of 2,048 pixels. The finished translations stay, with their patches as compressed PNGs, so a page the reader returns to shows its translation as soon as its image loads, without a job. Its place in the long strip keeps the shape of its image, so the strip does not jump.

The pages of a volume are translated as the address `file://v` followed by a digest of the volume's id; the letter keeps a host of digits from reading as an IP address. The local model names the series after the URL's host, so each volume has a series of its own: names such as `Chapter 12.cbz` do not tell one manga from another, and the file picker does not show the folder above the file. History shows the volume's name without a link, because a page cannot open a file from the device again by itself. A term added on the files page applies everywhere, because the volume's address would mean nothing in the glossary.

The right-click menu's items appear only on websites. On the files page, the buttons over each image offer the same actions.

### The playground runs the reader without the extension

The **Try Yomi without the extension** panel at `/playground` mounts the same `Reader` and starts a dedicated Web Worker on the first translation. The worker runs `JobRunner`, so ONNX inference can run while the page responds to clicks and scrolling. The worker asks the page to translate bubble text when the user picks Chrome's translator because the [Translator API is only available in windows](https://developer.chrome.com/docs/ai/translator-api). The playground reader stays off when the extension already runs on the page. It differs from the extension in five ways:

- A web page cannot add items to Chrome's menu, so the playground has no right-click actions. Its shortcuts are the extension's defaults, and they cannot be remapped.
- The models, saved translations and glossary go to the playground's own storage, apart from the extension's.
- The page is not cross-origin isolated, so the WASM models run on one thread and a page takes longer.
- The page has no host permission, so an image from another origin fails to load.
- Each time the reader selects an area, the playground requests permission to share the tab with `getDisplayMedia` and reads one frame.

## Models

Each weight file is pinned to a Hugging Face commit and checked against its SHA-256 before use. Every model runs on ONNX Runtime Web, which the extension bundles.

| Stage  | Model                                                              | License    | Size                                         |
| ------ | ------------------------------------------------------------------ | ---------- | -------------------------------------------- |
| Detect | `ogkalu/comic-text-and-bubble-detector`, `detector-v4-s_int8.onnx` | Apache-2.0 | 11 MB                                        |
| Read   | `kha-white/manga-ocr-base`, exported to ONNX                       | Apache-2.0 | 86 MB with WebGPU, 117 MB without; see below |
| Remove | The text mask of comic-text-detector                               | GPL-3.0    | 66 MB                                        |
| Remove | `ogkalu/aot-inpainting`, `aot.onnx`                                | GPL-3.0    | 23 MB, the first time a page needs it        |

manga-ocr is a ViT encoder and a BERT decoder that generates token by token. The engine runs both directly on ONNX Runtime, without Transformers.js: greedy decoding with the 6,144-token vocabulary of `kha-white/manga-ocr-base` is a short loop, and it avoids a second copy of ONNX Runtime. The encoder comes from `onnx-community/manga-ocr-base-ONNX`. With WebGPU, it is the 4-bit `encoder_model_q4f16.onnx` (50 MB). Without WebGPU, it is the int8 `encoder_model_quantized.onnx` (87 MB).

The decoder keeps its attention state between steps. `packages/engine/scripts/export-manga-ocr-kv.py` exports it from `kha-white/manga-ocr-base` as two graphs, and Yomi downloads them from [`salasebas/manga-ocr-kv-cache-onnx`](https://huggingface.co/salasebas/manga-ocr-kv-cache-onnx):

- `cross_kv` turns the encoder output into each layer's cross-attention keys and values, once per batch. It is fp32 on WebGPU (9.5 MB) and int8 on WASM (2.4 MB).
- `decoder_step` reads the last token, the cached self-attention keys and values, and the output of `cross_kv`. It returns the next token's logits and the self-attention cache with one more position. It is int8 (27 MB).

The script checks the cached logits against the full decoder before it quantizes the graphs, and two runs produce identical files. The decoders in `onnx-community/manga-ocr-base-ONNX` have no cache: each step reprocesses the whole prefix and recomputes the cross-attention keys and values over the encoder's 197 positions. optimum cannot export a BERT decoder with a cache, because its BERT export configuration has no past keys and values. [optimum ONNX export with past keys and values](https://huggingface.co/docs/optimum-onnx/en/onnx/usage_guides/export_a_model#exporting-a-model-using-past-keysvalues-in-the-decoder)

comic-text-detector has three heads on one YOLOv5 backbone: text blocks, a text mask and text lines. `packages/engine/scripts/export-text-segmenter.py` keeps the nodes the mask needs from `mayocream/comic-text-detector-onnx`, with the weights unchanged, and Yomi downloads the result from [`salasebas/comic-text-detector-seg-onnx`](https://huggingface.co/salasebas/comic-text-detector-seg-onnx). It reads a 1,024 × 1,024 image. An image longer than 1.5 times its width, such as a strip, is split into overlapping squares, so its letters keep enough pixels. [comic-text-detector](https://github.com/dmMaze/comic-text-detector)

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

Where the Translator API is missing, the first translation asks the user to choose another translator: the local model where WebGPU exists, and the API key in the extension. The choice becomes the setting and opens the settings, where the user downloads the model or enters the key.

Gemini Nano uses a fresh session per page. Its history follows the same series and chapter rules as WebLLM, with separate storage per target language and no summary or glossary. It receives numbered Japanese lines and, for previous pages, their translations. The offscreen document accepts the whole response before drawing a bubble. If the model is unavailable, a session exceeds 30 seconds, or an answer fails validation, Yomi translates the entire page with Chrome’s installed language pack. Without that pack it points to Settings. Cancellation stops the request. As with other translators, use **Retranslate** to replace a saved translation after switching.

The API key translator calls the provider through the [AI SDK](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data): `@ai-sdk/google` for Gemini, which sends the key in the `x-goog-api-key` header, and `@ai-sdk/openai-compatible` for the rest, which sends it as a bearer token in `Authorization`. The offscreen document has no `chrome.storage`, so it asks the service worker for the provider, model and key, and the service worker answers only the offscreen document. A server on the user's computer takes an address instead of a key; Ollama accepts the extension's requests only when it starts with `OLLAMA_ORIGINS=chrome-extension://*`. The request holds the page prompt and nothing else: the numbered texts, the target language and the series context, never an image. It uses the same prompt, keyed JSON schema, stream parser and retry as the local model, with the schema sent as a structured output. That schema leaves out `minLength`, which OpenAI's strict structured outputs reject; the parser still rejects an empty translation. A provider's 400, 401, 403 or 404, or an unreachable local server, points the user to the settings. Only the offscreen document bundles the AI SDK.

The local model gets one request per page through WebLLM's OpenAI-shaped API. The answer's JSON schema has one required key per text number, `"1"` to `"n"`, so constrained decoding cannot leave a text out. A plain array let Qwen3 4B skip texts on long pages. Qwen3 also opens every answer with an empty `<think></think>` block, even with thinking off, and the parser strips it. An answer that still fails to parse is retried once.

The answer streams, so the reader draws a page bubble by bubble. `PageAnswerStream` reports each translation as soon as its JSON string closes, and skips a translation that the check of the whole answer would reject. Text removal runs alongside the translation, so the pipeline sends a text region to the reader once the region has both its translation and its cleaned patches. The finished page then replaces the bubbles. Yomi saves it and writes the series context only after the whole page, as before. When an answer fails its check, the retry draws every bubble again. See [Bubbles as the local model writes them](#bubbles-as-the-local-model-writes-them) for the measurements.

`max_tokens` caps each answer at about three times the longest answer measured. Without the cap, Qwen3 4B sometimes repeats one character, such as `¡`, until the context is full: 3,857 tokens and over three minutes on one 12-text page. The cap for that page is 576 tokens, about 20 seconds, after which the retry starts. A shorter loop can still fit under the cap inside one text, so the parser also rejects a translation longer than 40 characters plus ten per source character. Of 1,724 translations measured, only that loop crossed the limit.

`patches/@mlc-ai%2Fweb-llm@0.2.89.patch` makes two changes to WebLLM. WebLLM 0.2.89 has no option for either, so the patch stays until it does.

The patch turns off the cache of compiled grammars. WebLLM compiles each JSON schema with xgrammar, whose cache keeps every compiled grammar with no size limit ([xgrammar's `GrammarCompiler`](https://xgrammar.mlc.ai/docs/latest/api/python/grammar_compiler.html)). Pages with a different number of texts need different schemas, and the cached grammars filled xgrammar's WASM memory, which stops at 2 GB: Qwen3 4B aborted with `GrammarMatcherInitError` after 28 pages, and models with a 250,000-token vocabulary, such as Qwen3.5 and Gemma 2, after 4 to 6. With the cache off, Qwen3 4B translated 74 pages in a row.

The patch also compiles every WebGPU pipeline of the model while the model loads. A model library holds several WebGPU modules, and the loader WebLLM takes from TVM's web runtime asks only the first module for its kernels ([TVM's `asyncLoadWebGPUPipelines`](https://github.com/apache/tvm/blob/46e6e596c8603e2d90b5d4d0d72fd4a39495e067/web/src/runtime.ts#L2254-L2311)). For Qwen3 4B, that module holds 4 of the library's 106 kernels. The others, for prefill, decode and sampling, compiled on first use with the synchronous `createComputePipeline`: over 40 during the first request. Chrome compiles such a pipeline on the main thread of its GPU process, which also draws every tab, so the first request after loading froze the screen ([#52](https://github.com/salasebas/yomi/issues/52)). With Metal's shader cache cold, one frame took 1.0 s. The patch keeps every WebGPU module the library loads and compiles all 106 kernels with [`createComputePipelineAsync`](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/createComputePipelineAsync), which Chrome runs on worker threads.

WebLLM and the API key translator share the series context. It comes from the page URL: the series is the host and the path up to the first segment with a digit, and the chapter is the whole path. Reading the next chapter keeps the last two pages; jumping elsewhere keeps only the summary and the glossary. Every four pages, the request also asks the model to refresh the summary and the glossary. Per-site rules were not needed for the readers tested, and a site whose URLs break this rule can get one later.

### The reader's glossary and notes

The user writes glossary terms: a source term, its translation, an optional note, and either one site or every site. They live in IndexedDB, and the glossary imports and exports as a JSON file. The reader loads the glossary for each translation and selects terms that appear in the source text. A site-specific term applies to the matching hostname and takes precedence over a global term with the same source. A term applies to every target language.

In the extension, **Add a term** opens an extension window so the manga site cannot read the form or capture its input events. The reader sends the bubble text over a tab port. The window writes the term to IndexedDB and tells the reader to translate the image again. The playground displays the form inline. Every write announces itself on a `BroadcastChannel`, and an open options page or playground lists the new term.

The local model gets the matching terms, with their notes, in its system prompt. The prompt omits series glossary entries and previous-page lines whose sources overlap a matching term. Qwen3 4B followed the series entry `相川さん → Sensei Shikawa` over the term `相川 → Haruka` while both were in the prompt. The story summary keeps the old name until the next refresh. On page 14 of Balloon Dream, Qwen3 4B recorded 相川さん as `Hirayama-san` in its series glossary, history and summary. After adding `相川 → Haruka`, all three translations of page 8 used `Haruka-san`. Translation notes let the reader keep or drop honorifics, choose a casual or formal tone, and add up to 300 characters of free text. The system prompt starts with the instructions, the notes, and the matching terms sorted by source. It stays byte for byte the same up to the series context while those terms and notes do not change. WebLLM 0.2.89 still prefills the whole prompt on each page (see [What to optimize](#what-to-optimize)).

Yomi replaces each term with a numbered placeholder such as `{1}` before sending the text to Chrome’s translator. After translation, Yomi replaces each placeholder with the term’s translation. Where terms overlap, the one that starts first wins, and of those starting at the same place the longest, so `桜野ツバメ` wins over `ツバメ`. A text whose placeholders do not all come back is translated again without them, and its terms are then not applied.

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

## Storage

| Store                  | Holds                                                                                                                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cache API              | ONNX weights, keyed by their pinned URL, and WebLLM weights and model libraries in the caches WebLLM reads.                                                                                                            |
| IndexedDB              | Translations, image keys, page URLs and titles, series contexts, save times, glossary terms, and copies of open volumes in `yomi-open-volumes`.                                                                        |
| `chrome.storage.local` | Settings, including translation notes, and the API key translator's provider, model and key under their own key, which content scripts never read. Also the last page read of up to 200 volumes. Never `storage.sync`. |

Use **Retranslate** to apply glossary or notes changes to a saved translation. **Add a term** translates the current image again when you save the term.

Yomi never caches a screenshot or an area translation. Outside incognito tabs, the selected text can still enter the translator’s series context. The API key translator sends the text and series context to the configured provider.

The `unlimitedStorage` permission exempts all of it from quota and eviction. A missing or corrupt model downloads again. When the offscreen document or the playground worker starts, it deletes every file in the model caches that no model of the running version lists for WebGPU, WASM or the local LLM, such as the weights a newer version replaced or a model file pinned to an older commit. It reads only the caches that current models use, so a change that drops the last model of a cache, such as the last local LLM, must delete that cache itself. An open IndexedDB connection closes as soon as another page asks to delete or upgrade the database, so **Clear saved translations** never waits on a reader tab.

A model library is replaced by pinning the new one in `packages/engine/src/translation/model-libraries.ts`. Each app serves a library at `webllm/<sha256>/<file>`, so a library with other bytes gets a new URL even when its file name stays the same. WebLLM 0.2.89 keeps every library it loads from an `http` URL without `localhost` in its `webllm/wasm` cache, keyed by that URL, and returns the stored copy on every later load before checking it against the pinned SHA-256 ([WebLLM's `reloadInternal`](https://github.com/mlc-ai/web-llm/blob/v0.2.89/src/engine.ts#L415-L449)). Under a fixed URL, the playground would load the old library and fail that check on every load ([#79](https://github.com/salasebas/yomi/issues/79)). The startup cleanup deletes every entry in `webllm/wasm` that is not the URL where the running version serves a current library, so the old library does not stay on disk. The extension and `astro dev` load libraries from a `chrome-extension://` or `localhost` URL, which WebLLM does not store.

Yomi uses the image URL as the cache key with the target language. For data URLs, including images read from blob URLs, it stores the SHA-256 hash of the URL to avoid saving the image.

A job from an incognito tab saves neither its result nor the series context. The offscreen document reads `incognito` from the tab of the port that sent the job, because in Chrome's default `spanning` mode incognito tabs share the extension's process and IndexedDB. [Incognito manifest key](https://developer.chrome.com/docs/extensions/reference/manifest/incognito)

Results and series contexts stay until the user clears them, or until one day, one week or 30 days after they were last saved, as set under **Auto-delete translations** in the options page. Each job deletes the expired ones before it looks for its own result, and the options page does the same when it opens and when the setting changes. Nothing deletes them while Yomi is idle, because the service worker only routes messages.

**History** lists the results newest first, one row per run of results saved on the same page, with a link to that page. Each result keeps the page's URL and `document.title` for it. Deleting a row deletes its results and the series context of its page, and a toast offers to undo it. Version 3 of the database added the page, the image key and the save times. Upgrades from earlier versions clear saved translations and series contexts because the old records lack the referring page address or save time. Version 4 adds the glossary store and keeps version 3 translations and series contexts. The upgrade also preserves the glossary from earlier builds.

The storage card shows the size of IndexedDB from `usageDetails` in `navigator.storage.estimate()`, which only Chromium reports. The total includes the glossary and local file copies. Clearing saved translations leaves both in place. WebLLM keeps its weights in the Cache API.

## Manifest V3 rules

- Chrome treats JavaScript and WASM fetched at runtime as remote code, which is forbidden; data is allowed. Only weights download at runtime.
- The extension bundles ONNX Runtime's `ort-wasm-simd-threaded.asyncify.wasm` as an asset, the `yomi:onnx-runtime` WXT module in `apps/extension/modules` copies its `ort-wasm-simd-threaded.asyncify.mjs` under `onnx-runtime/`, and `useOnnxRuntimeFiles()` points ONNX Runtime at both. ONNX Runtime cannot find them itself: WXT defines `import.meta.url` as `self.location.href` in every entrypoint ([wxt#392](https://github.com/wxt-dev/wxt/issues/392)), which breaks the URL that ONNX Runtime builds for its threads. The `.mjs` cannot be a `?url` asset: in development that URL points at WXT's dev server, and ONNX Runtime imports a loader from another origin through a `blob:` URL, which the extension's CSP blocks.
- WebLLM downloads each model's library WASM from GitHub unless told otherwise. The `yomi:model-libraries` WXT module in `apps/extension/modules` downloads each library listed in `packages/engine/src/translation/model-libraries.ts` at build time, checks its size and SHA-256, and adds it to the extension at `webllm/<sha256>/<file>`. WebLLM then loads it from the extension with a subresource integrity check.
- The `yomi:pdfjs` WXT module in `apps/extension/modules` copies PDF.js's worker, its character maps and the WASM of its image decoders (JPEG 2000, JBIG2 and color profiles) under `pdfjs/`, so they load from the extension's origin in development too: a worker cannot start from WXT's dev server.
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

The playground at `/playground` in `apps/web` holds the test pages: published Japanese manga pages from OpenMantra's dataset with their reference text, the same pages degraded (half resolution, heavy JPEG compression, a scan, upscaled and a long strip), full-color pages with vertical text from Japan's Personal Information Protection Commission, horizontal Japanese text from Pepper&Carrot, and pages embedded the ways reader sites embed them: `srcset`, inside a link, letterboxed with `object-fit: contain`, in a scrolling panel, as a `blob:` URL, from another origin, added after load, drawn on a `<canvas>` and as a CSS background image. A Korean page and five Chinese pages stay there for #4. `apps/web/public/samples/LICENSES.md` lists the sources.

The website publishes the playground so anyone can try Yomi. Only `astro dev` shows the case from another origin, which works only between `localhost` and `127.0.0.1`. An integration in `apps/web/integrations` serves the pinned WebLLM model library at `/webllm/<sha256>/<file>`, in dev and in the build, so the panel offers the local model too.

Unless a point says otherwise, each run loaded the built extension into Chrome for Testing with Playwright and translated into Spanish with Qwen3 4B.

- **WebGPU and the Translator API in the offscreen document.** WebGPU is available there. `Translator` exists in the offscreen document, but Chrome for Testing cannot download a language pack. In Google Chrome, with the Japanese to Spanish pack installed, the Chrome translator translated a playground page.
- **OCR.** On the tested page, manga-ocr read 16 of 17 texts exactly as OpenMantra's reference, with every backend combination.
- **MI-GAN against `mayocream/lama-manga-onnx`.** On the text crops of 20 real pages, MI-GAN left cleaner fills, ran 13 times faster on the CPU and is 7 times smaller (28 MB against 198 MB). AOT-GAN later replaced MI-GAN; see [Leftovers of the text mask](#leftovers-of-the-text-mask).
- **The mask.** Otsu's minority side is good enough inside bubbles and over plain backgrounds. It fails on outlined title lettering over textured art, where the outline and the fill fall on different sides. It also cannot tell letters from a bubble outline inside the same box, which is what the text mask fixes; see [Text removal starts from a text mask](#text-removal-starts-from-a-text-mask).
- **The local model.** Six WebLLM models translated the same 9 OpenMantra pages into Spanish on a test page that uses the engine's prompt, schema and series context, outside the extension. Qwen3 4B and Qwen3 8B translated every page, with a median of 11.2 s and 12.5 s per page. A reviewer judged 50 of the 124 bubbles misleading for Qwen3 4B and 35 for Qwen3 8B, against OpenMantra's English reference. Qwen3.5 4B and Qwen3.5 2B were slower and fell into repetition loops, and Qwen3.5 9B and Gemma 2 2B JPN hit the grammar memory limit before the patch. Qwen3 4B stays the only local model: Qwen3 8B makes fewer mistakes but doubles the download to 4.6 GB and needs 5.7 GB of VRAM.
- **Long reading sessions.** With the patched WebLLM, Qwen3 4B translated 74 pages in a row in one tab; before the patch it aborted after 28.
- **The freeze on the first request.** On an Apple M5 Pro, with Metal's shader cache cleared, the playground tab's longest frame while the first three pages translated took 1,007 and 1,008 ms in two runs before the patch compiled every pipeline while loading, and 92 and 94 ms after. With the cache warm, it took 65 and 68 ms before and 21 and 19 ms after. Loading the model took 0.5 to 0.9 s longer with the cache cleared and 0.1 to 0.3 s longer with it warm. The [local translation benchmark](../apps/web/tests/README.md#measure-the-local-model) ran three rounds per build, alternating builds: the median round took 63.4 and 64.7 s before and 67.6 and 64.9 s after, the median page 7.7 s before and 7.7 and 8.0 s after, with the same time to first token and decoding speed.
- **The reader in the playground.** In headless Chromium, with a stand-in for Chrome's translator, the in-page reader translated a published page in 23 s, model downloads included. Turning the switch off and on while two pages were translating left every page translated.
- **Bubbles only in the playground.** In headless Chromium, with a stand-in for Chrome's translator, Rasetugari p. 39 kept its three texts outside bubbles as drawn and translated the other nine. With the setting off, the page translated again with all twelve. With the setting back on, the saved page drew the same pixels as the first run.
- **Every playground case** translated end to end. A full page takes 12 to 31 seconds with Qwen3 4B: detection about 0.2 s, reading 2 to 6 s, translation 7 to 26 s, and text removal 2 to 7 s alongside the translation. The three-page strip took 45 s. Translation is the slow step.

### Which text bubbles only keeps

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

The pages hold 14 narration captions: 8 on Tencho Isoro pp. 11 and 20, 4 in the privacy manga and 2 on Pepper&Carrot. The detector labels 13 of them `text_bubble` and finds a bubble around each, so the setting keeps them without a rule of its own. The exception is the caption of Pepper&Carrot episode 4, dark text on a pale translucent box over a night sky, which the setting leaves untranslated. The flashback on Boureisougi pp. 17 and 18, told in ovals without tails, is labeled `text_bubble` throughout.

The setting keeps a region when its text sits inside a detected bubble, whatever the text's label. The label and the bubble disagree on 5 of the 580 boxes. Four `text_free` boxes sit inside a bubble: the laugh on Balloon Dream p. 35, two titles, and the header of a web page on a phone. One `text_bubble` box sits outside every bubble: a line of speech in the privacy manga whose bubble the detector missed. Filtering by label would drop the laugh and keep that line. Filtering by bubble also lets a saved page answer both settings, because each saved region keeps whether it is inside a bubble but not the detector's label.

Only 2 of the 580 boxes hold a sound effect. The detector misses the other drawn sound effects, such as ズゥウウン on Balloon Dream p. 8. On these pages, the setting mostly leaves screens, signs and speech outside bubbles as drawn.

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

#### Local model trials

Each trial ran on the [local translation benchmark](../apps/web/tests/README.md#measure-the-local-model), nine OpenMantra pages with Qwen3 4B on the Apple M5 Pro. With JSON answers a round takes a median of 64.3 seconds. None was kept.

| Trial                                              | Result                                                                                                                                                                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Numbered lines instead of JSON                     | Pages without a refresh took 20% less time, but in 3 of 7 rounds the model wrote all 16 translations of one page on the first line and looped until `max_tokens`. A grammar that banned `2. ` inside a line looped in 1 of 6 rounds. |
| Previous pages as earlier chat turns, for KV cache | Only the third page of a series reused the cache, and the second page took about 0.6 s longer.                                                                                                                                       |
| Previous pages without the Japanese                | Pages without a refresh took 3% less time, inside run-to-run noise.                                                                                                                                                                  |
| Qwen3 1.7B instead of Qwen3 4B                     | Finished pages took about 40% less time, but 5 of 22 requests looped until `max_tokens` and one page failed.                                                                                                                         |

#### Visual context for dialogue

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

#### Gemini Nano with recent dialogue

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

#### Bubbles as the local model writes them

Issue #48 streams the answer of the local model, and the reader draws each bubble once its translation and its cleaned patches are ready. Every run below used headless Chromium 159 with WebGPU on the Apple M5 Pro.

The [local translation benchmark](../apps/web/tests/README.md#measure-the-local-model) ran three rounds on main, three on the change, and then three more on main. A page's time is the median of its three rounds. The six pages without a refresh are summed. Times are in seconds.

| Run              | Median round | Six pages without a refresh | First translation, median |
| ---------------- | -----------: | --------------------------: | ------------------------: |
| main, first run  |         77.4 |                        42.2 |                           |
| Change           |         65.5 |                        38.5 |                      1.57 |
| main, second run |         66.9 |                        39.0 |                           |

The six pages took 38.5 s with the change and 39.0 s on the second run on main, so the whole page takes no longer. The first run on main took 42.2 s because it decoded slower: a median of 37.1 tokens per second, against 42.6 with the change and 40.5 on the second run. The first translation of a page without a refresh came after 1.24 to 2.54 s, a median of 0.46 s after the first token. On a page that refreshes the summary and glossary, the model writes them after the translations, so the first translation comes after about 1.1 s, and every bubble shows before the page is done.

The [translation benchmark](../apps/web/tests/README.md#measure-translation-latency) ran once on main and once on the change, with Qwen3 4B. The first bubble is the time from submission until the job sends the reader its first translated and cleaned bubble. On main, the reader draws nothing before the total. Times are in seconds.

| Fixture                            | State | Total, main | Total, change | First bubble, change |
| ---------------------------------- | ----- | ----------: | ------------: | -------------------: |
| Tojime 004                         | Cold  |       19.47 |         19.03 |                 6.83 |
| Tojime 004                         | Warm  |       13.27 |         12.76 |                 2.59 |
| Tojime 007                         | Warm  |       10.22 |          9.24 |                 3.16 |
| Balloon Dream 009                  | Warm  |       13.94 |         13.05 |                 2.84 |
| Tencho Isoro 020 (JPEG quality 12) | Warm  |       10.36 |         10.77 |                 2.02 |
| Tojime 009–011 (strip)             | Warm  |       19.07 |         18.90 |                 6.20 |

#### Text removal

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

Every cleaned and translated page was compared by eye, whole and zoomed into each text box. Text mask left the bubbles clean and their outlines whole. Standard's MI-GAN left smudges inside bubbles, smeared faces and panel borders that crossed a text box, left colored blotches on the page upscaled 2 times, and its flat fill cut a white rectangle into the hair on the scan. Text mask's flaws:

- The scan keeps one vertical dash of a letter, which the text mask did not mark. `ppc-literacy03` keeps one small stroke.
- On noisy pages, such as the scan and the page at JPEG quality 12, the fill shows faint gray patches where the letters were. Standard leaves faint ghosts on the same pages.
- The first version painted every letter in one flat color, which showed as blocks on Pepper&Carrot's painted sky and banner. The fill now spreads the band inward and smooths it, and the blocks are gone.

#### Leftovers of the text mask

Issue #66 looked for the cause of each flaw listed above and tried the cheapest fix first. Every run read the 46 Japanese playground pages in Google Chrome on the Apple M5 Pro, cross-origin isolated with 4 WASM threads, and alternated main and the candidate on each page in one session. Times are the sum of the warm `yomi:clean` of the pages. Every cleaned page was compared with the original and with main, zoomed into each flawed text box.

The causes:

- **Faint gray patches.** JPEG compression leaves ringing around each letter, confined to the 8 × 8 block of the stroke. Its gray differs from the band by 6 to 24 levels. The text mask marks the strokes only, and the band tolerance of 24 accepts the ringing as background, so the fill kept it.
- **Smears over artwork.** MI-GAN scales every crop to 512 × 512 and drew a face where letters crossed one on the strip.
- **The scan's dash, the outline gap and `○` tail on `ppc-literacy03`, and the dot on Tojime 004.** The text mask is near 0 on the dash and marks outline pixels where the outline meets the letters on `ppc-literacy03`. The dot on Tojime 004 lies outside the text box the detector returns.

What was tried. Each row compares a candidate with the version just before it in the same run, so the sums of different rows do not add up:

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

#### The largest crops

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

#### Downloads of the first translation

Each model used to download when its stage first ran, one file after another. The network then sat idle while the detector loaded and ran, and while manga-ocr loaded and read. Each run below opened the playground in a new Google Chrome 158 profile with WebGPU, on the Apple M5 Pro, and timed the press of **Translate** on Tojime 004 until the **Original** button appeared. A stand-in for Chrome's translator answered at once, so the time is the models' download and work. The fast connection is the direct one, where one file downloads at about 100 Mbit/s. The throttled one goes through a local proxy that limits all connections together to 20 Mbit/s and adds 40 ms to each connection's setup. Times are medians; "idle" is the time no model request was open.

| Order                                                         | Fast runs |   Fast | Idle, fast | Throttled runs | Throttled |
| ------------------------------------------------------------- | --------: | -----: | ---------: | -------------: | --------: |
| Each model when its stage starts, one file at a time (before) |         4 | 13.2 s |      2.8 s |              2 |    69.8 s |
| Each model when its stage starts, its files at once           |         4 | 12.4 s |      2.8 s |              2 |    69.0 s |
| The next model as soon as the previous one has downloaded     |         4 | 11.7 s |      0.8 s |              2 |    68.5 s |
| Every model a page needs at once, one file at a time          |         8 | 10.7 s |      1.5 s |              2 |    68.0 s |
| Every model a page needs at once, its files at once           |         4 |  9.4 s |      0.7 s |              2 |    67.3 s |
| The same, at most six files of a model at once (shipped)      |         4 |  9.9 s |      0.7 s |              2 |    66.7 s |

Yomi now starts every model a page needs when the job starts, and downloads up to six files of each model at once: the first translation takes 9.9 s instead of 13.2 s on the fast connection, and 66.7 s instead of 69.8 s on the throttled one. Each stage joins its model's download. While the three download, the **Translate** button shows their progress summed, counting the files already stored, so its percentage only climbs from one stage to the next, and the options page lists every download that runs. Once the page is translating, the button reads **Translating** until the page is done, even while text removal still downloads the text mask or AOT-GAN.

- **Hugging Face.** Every file redirects to one CDN host, `us.aws.cdn.hf.co`. Through curl, three files over one HTTP/2 connection took 9.7 and 10.2 s at once, against 10.4 s one after another. In Chrome, the 163 MB took 8.8 s of network time with every file at once, against 10.7 s one after another. Hugging Face answered every request, with up to six at once.
- **Throttled.** The link is the limit: the 163 MB need 65.2 s at 20 Mbit/s, so no order can finish much sooner than the 66.7 s measured, and one model at a time took 69.8 s. The detector shares the link with the other models, so the job reaches its **Finding text** step at 23 s instead of about 6. With each model's own percentage, the button climbed to 100% for the detector and then restarted at 40% for manga-ocr and at 80% for the text mask. With the summed progress, it climbs from 0 to 33% before **Finding text**, and on until manga-ocr is stored. When the text mask is still downloading then, it finishes during the **Reading** and **Translating** steps.
- **AOT-GAN stays on demand.** The text mask needed an inpainting model on 17 of the 46 Japanese playground pages, so downloading it at the start would add 23 MB to most first translations. MI-GAN, which AOT-GAN replaced, was 28 MB.
- **Memory.** A file stays in memory until it is verified and stored. With every file a page needs at once, that is up to the whole 163 MB with WebGPU and 193 MB without, where one file at a time held at most 66 and 87 MB. A model fetches at most six files at once, so the local model's 77 files hold at most 354 MB, where one at a time held 194 MB.

#### Page scheduling

When a reader jumped from page 1 to page 5, the old queue translated pages 2 and 4 first. Page 2 already had a place in the queue. Page 4 was above the screen but still inside the observer's margin, and came first in document order.

Each `Reader` now sends one job at a time. When it finishes, the reader checks which images are on screen, including clipping by scroll containers and by bars pinned over the page. It picks the topmost visible page, then the nearest page below, then the nearest above. A manual request stays queued with the URL of the chapter where the user clicked. Automatic translation only considers images in the observer's 50% vertical margin. Scrolling away does not interrupt a running job.

`JobRunner` still serializes work across readers sharing one document. ONNX runs cannot interleave. Qwen requests and series context writes follow the order in which pages run.

The [benchmark](../apps/web/tests/README.md#measure-page-scheduling) uses six pages of Tojime no Siora. With automatic translation on, the reader jumps to page 5 while page 1 runs. For the manual case, the reader requests pages 1 and 2, jumps to page 5 and requests it. The timer stops when the complete translation canvas aligns with page 5. The last column measures how much longer page 6 takes after page 5 in the scroll case.

| Translator      | Queue         | Scroll to page 5 | Click page 5 | Page 5 to 6 |
| --------------- | ------------- | ---------------: | -----------: | ----------: |
| Chrome stand-in | Original      |           4.94 s |       3.70 s |      1.11 s |
| Chrome stand-in | Visible first |           2.48 s |       2.50 s |      1.11 s |
| Qwen3 4B        | Original      |          38.53 s |      30.39 s |      8.55 s |
| Qwen3 4B        | Visible first |          19.58 s |      20.10 s |      8.34 s |

Both translators finished pages 1, 2, 4, 5, 6 before the change and 1, 5, 6, 4 after it on scroll. Page 2 left the margin before its turn. Clicks changed from 1, 2, 5 to 1, 5, 2.

The comparison used the reader from `b245fd6` and the updated reader in headless Chromium 159 on an Apple M5 Pro with WebGPU and single-threaded WASM. Chrome for Testing cannot download language packs. Its stand-in waits 148 ms for a session and 8 ms per bubble, based on the Chrome translation benchmark. The table reports medians of three rounds for the stand-in. Qwen ran once per version with fresh series context for each scenario. Treat its timings as individual observations.

An earlier extension build with four WASM threads confirmed the same page order with the stand-in. The median wait on scroll fell from 3.13 to 1.38 s, and on click from 2.41 to 1.58 s. Each version ran six rounds per case. Five scroll samples already showed page 5 as complete before the jump, so the comparison excludes four original and one updated sample.

We left speculative OCR out of this change. In the updated Qwen run, the time from job start to translation was 0.99 to 1.46 s per page. That bounds how much work could move into the previous translation. With the Chrome stand-in, text removal already uses ONNX during the short translation step. Reading ahead would also risk spending that work on a page the reader skips. Issue #51 still needs a separate experiment to measure the effect on latency and peak WASM and GPU memory before enabling overlap.

#### What to optimize

- **Text removal.** The strip's segmentation and its remaining AOT-GAN runs take most of `yomi:clean`. Without WebGPU, the segmentation takes most of the 51.6 s: the 28 pages with text that needed no inpainting took 21.0 s, a median of 0.72 s each. [ONNX Runtime Web performance diagnosis](https://onnxruntime.ai/docs/tutorials/web/performance-diagnosis.html)
- **manga-ocr.** Without WebGPU, the int8 encoder on WASM takes most of the 122 s that 46 pages need. With WebGPU, the encoder output reaches `cross_kv` through CPU memory, and keeping it on the GPU would save a copy per batch. [ONNX Runtime Web I/O binding](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html#keep-tensor-data-on-gpu-io-binding)
- **Qwen3 4B.** Measure each change with the [local translation benchmark](../apps/web/tests/README.md#measure-the-local-model), and check that names stay consistent and every translation maps to its source bubble. WebLLM 0.2.89 keeps its KV cache only when a request extends the previous conversation exactly. [WebLLM request preparation](https://github.com/mlc-ai/web-llm/blob/v0.2.89/src/engine.ts#L1630-L1657) · [WebLLM completion metrics](https://github.com/mlc-ai/web-llm/blob/v0.2.89/src/engine.ts#L1112-L1160)
- **Image work and rendering.** Trace image fetch and decode, mask creation, PNG encoding and decoding, and the font load and canvas draw in the reader. Moving image work to a worker also adds transfer overhead. Keep the time to the first bubble, which both benchmarks report, separate from the time to the full overlay. [Chrome Performance panel](https://developer.chrome.com/docs/devtools/performance/reference) · [Transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects)

Run one experiment at a time. Compare repeated runs on the same hardware and check output against the fixtures. For changes that increase concurrency, record peak ONNX and xgrammar WASM heap sizes and GPU memory in the extension. The JavaScript heap does not capture those allocations. The xgrammar limit described above is 2 GB. Compare GPU use against the unchanged run and check for device loss on lower-memory hardware.

## Open decisions

- Whether to offer Qwen3 8B instead of Qwen3 4B. Both get many bubbles wrong.
- Detecting the source language automatically, once #4 adds a second one.
