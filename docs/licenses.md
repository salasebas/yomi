# Third-party licenses

Yomi's own code is under the [GPL-3.0](../LICENSE). This page lists what the extension bundles or downloads from others, and under which license. The options page also shows each model's license next to its size.

## Downloaded at runtime

Each file is pinned to a commit and checked against its SHA-256 before use. The pins live in `packages/engine/src/models.ts` and `packages/engine/src/translation/local-models/`.

| Model                                       | Used for                         | Source                                                                                                                                                                                    | License    |
| ------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Comic text and bubble detector (int8)       | Finding bubbles and text         | [ogkalu/comic-text-and-bubble-detector](https://huggingface.co/ogkalu/comic-text-and-bubble-detector)                                                                                     | Apache-2.0 |
| manga-ocr base (q8 ONNX) and its vocabulary | Reading Japanese                 | [onnx-community/manga-ocr-base-ONNX](https://huggingface.co/onnx-community/manga-ocr-base-ONNX), [kha-white/manga-ocr-base](https://huggingface.co/kha-white/manga-ocr-base)              | Apache-2.0 |
| AOT-GAN inpainting                          | Removing text over artwork       | [ogkalu/aot-inpainting](https://huggingface.co/ogkalu/aot-inpainting), trained by [zyddnys/manga-image-translator](https://github.com/zyddnys/manga-image-translator)                     | GPL-3.0    |
| comic-text-detector, text mask head         | Finding the letters to remove    | [salasebas/comic-text-detector-seg-onnx](https://huggingface.co/salasebas/comic-text-detector-seg-onnx), from [dmMaze/comic-text-detector](https://github.com/dmMaze/comic-text-detector) | GPL-3.0    |
| Qwen3 4B (q4f16_1, MLC)                     | Translating with the local model | [mlc-ai/Qwen3-4B-q4f16_1-MLC](https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC)                                                                                                         | Apache-2.0 |

The model card of `ogkalu/aot-inpainting` says MIT, but the weights are the checkpoint that zyddnys trained for manga-image-translator, a GPL-3.0 project. Yomi lists the license of the project that trained them.

## Bundled in the extension

| Component                                                                                                           | Used for                                                        | License                                                                                                |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| ONNX Runtime Web 1.31, with its WASM                                                                                | Running the detector, OCR, AOT-GAN and the text mask            | MIT                                                                                                    |
| WebLLM 0.2.89                                                                                                       | Running the local model                                         | Apache-2.0                                                                                             |
| Qwen3 4B model library for WebGPU, from [mlc-ai/binary-mlc-llm-libs](https://github.com/mlc-ai/binary-mlc-llm-libs) | The compiled kernels WebLLM loads                               | Apache-2.0                                                                                             |
| Comic Neue Bold                                                                                                     | Lettering the translations                                      | OFL-1.1, text in `apps/extension/public/fonts/comic-neue-OFL.txt`                                      |
| [Bangers](https://github.com/googlefonts/bangers)                                                                   | Lettering the translations                                      | OFL-1.1, text in `apps/extension/public/fonts/bangers-OFL.txt`                                         |
| [Atkinson Hyperlegible](https://github.com/googlefonts/atkinson-hyperlegible) Bold                                  | Lettering the translations                                      | OFL-1.1, text in `apps/extension/public/fonts/atkinson-hyperlegible-OFL.txt`                           |
| The logo, and the lettering preview's manga panel                                                                   | The extension's icon, and the preview in the lettering settings | Made for Yomi with AI; no third-party license                                                          |
| Inter Variable                                                                                                      | Interface text                                                  | OFL-1.1                                                                                                |
| Svelte, bits-ui, svelte-sonner, zod                                                                                 | Interface and validation                                        | MIT                                                                                                    |
| unzipit 2.1                                                                                                         | Reading ZIP and CBZ archives on the files page                  | MIT                                                                                                    |
| PDF.js 6.5, with its worker, image decoders and Adobe's character maps                                              | Reading PDFs on the files page                                  | Apache-2.0; the decoders are BSD and MIT and the maps BSD, notices in `pdfjs/wasm/` and `pdfjs/cmaps/` |
| idb, Lucide icons                                                                                                   | IndexedDB access, icons                                         | ISC                                                                                                    |

## Test pages

The pages on the website's playground come from OpenMantra (CC BY-NC 4.0) and Pepper&Carrot (CC BY 4.0). They are not part of the extension. See `apps/web/public/samples/LICENSES.md`.
