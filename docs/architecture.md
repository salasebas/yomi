# Architecture

Yomi is published on the Chrome Web Store as **Yomi — Manga Translator**. It translates manga, manhwa and manhua pages in the browser.

## Principles

- **Local-only.** Every stage runs on the user's device. Pages and text never leave the browser, and there is no backend. The only network traffic is downloading model weights from static hosting.
- **The engine is separate from every interface.** The extension is a thin shell over the engine, so another shell can reuse it later.

```
              apps/extension (WXT + Svelte)
                            │
                     packages/engine
                 TypeScript · Workers · ONNX Runtime Web
                            │
   01 Bubble detection      ONNX model
   02 Text recognition      OCR for Japanese, Korean and Chinese
   03 Translation           local model
   04 Text removal          masks and inpainting
   05 Rendering             canvas and typography
                            │
                     translated page
```

## Repository layout

| Path                     | Role                                                                                                                                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/extension`         | WXT + Svelte. The Chrome MV3 extension, the product.                                                                                                                                                |
| `apps/web`               | The landing page. Astro, with Svelte for `svelte-ui` components.                                                                                                                                    |
| `packages/engine`        | Framework-free TypeScript. The pipeline. Each stage is a folder under `src/` (`detection`, `ocr`, `translation`, `inpainting`, `rendering`, `storage`).                                             |
| `packages/theme`         | Framework-free CSS: design tokens, dark mode, font. Shared by every UI package.                                                                                                                     |
| `packages/svelte-ui`     | shadcn-svelte components. Has its own `components.json`, so the CLI runs inside it. A React app would get a sibling `react-ui` over the same theme. Its `limits.json` sets each component's limits. |
| `packages/eslint-plugin` | Design-system lint rules for this repo: `component-limits` enforces `limits.json`.                                                                                                                  |

An app's stylesheet imports `@yomi/theme/theme.css`, which brings in Tailwind, then its UI package's `styles.css`, which registers that package with Tailwind's `@source`.

A stage moves to its own package only when it gets a second consumer or heavy dependencies the other stages must not load. The stages share types and run as one pipeline, so separate packages now would add build config without a payoff.

## Stack

| Technology               | Role                                  |
| ------------------------ | ------------------------------------- |
| Vite                     | Build, under both Astro and WXT       |
| WXT                      | Browser extension framework           |
| TypeScript               | Business logic                        |
| ONNX Runtime Web         | Model inference (`onnxruntime-web`)   |
| WebGPU                   | GPU acceleration                      |
| WASM                     | CPU fallback                          |
| Canvas / OffscreenCanvas | Image processing, also inside workers |
| IndexedDB                | History and projects                  |
| Cache API / OPFS         | Model storage                         |

## Constraints

- **Svelte has a runtime.** It is small because the compiler does most of the work, but it is not zero.
- **Browser storage can be evicted.** Version every model, verify each download, resume interrupted ones, and recover when a cached model is gone.
  - Extension: request the `unlimitedStorage` permission. Chrome documents that it exempts the extension from quota limits and from eviction.
- **WebGPU does not run every ONNX model.** Check each model's operators against the WebGPU execution provider and measure real speed. Keep the WASM provider as the fallback.
- **Transformers.js stays an option.** For autoregressive models, tokenization and complex OCR it can save a lot of code. Use ONNX Runtime directly where it gives a measured advantage.
- **Manifest V3 forbids remotely hosted code.** Chrome treats JavaScript and WASM fetched at runtime as remote code, and data as allowed.
  - Bundle the ONNX Runtime `.wasm` and `.mjs` files inside the extension. A CDN `wasmPaths` is not allowed.
  - Model weights are data, so the extension may download them at runtime.
- **Extension CSP.** Chrome's minimum for extension pages is `script-src 'self' 'wasm-unsafe-eval'; object-src 'self';`, which allows WASM.
- **The MV3 background is a service worker** with no DOM. Where inference runs in the extension (an offscreen document, the side panel, or a worker they start) is an open decision.

## Open decisions

- Where the extension hosts inference, and whether WebGPU works there. Measure first.
- The first model for each stage, chosen by operator support and measured speed.

## Sources

- Remote hosted code: https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code
- Extension CSP: https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy
- Extension storage and eviction: https://developer.chrome.com/docs/extensions/develop/concepts/storage-and-cookies
- ONNX Runtime Web deploy: https://onnxruntime.ai/docs/tutorials/web/deploy.html
- ONNX Runtime WebGPU: https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html
- WXT: https://wxt.dev/guide/essentials/project-structure.html
