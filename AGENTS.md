# Yomi — Manga Translator

A Chrome MV3 extension (`apps/extension`) that translates manga pages on the user's device with `packages/engine`, plus a landing page (`apps/web`, Astro). Read `docs/architecture.md` before changing the pipeline, the package layout, or how models are loaded and stored.

## Local-only

Everything runs on the user's device: detection, OCR, translation, inpainting and rendering. Pages and text never leave the browser. There is no backend; the only network traffic is downloading model weights from static hosting.

## UI

Read `DESIGN.md` before changing any interface.

- Primitives first: build every Svelte interface from the shadcn-svelte primitives in `packages/svelte-ui`, composed and styled through their variants and the theme tokens in `packages/theme/theme.css`.
- Components in `packages/svelte-ui/src/components/ui` stay as the shadcn-svelte registry generates them. Change their look through `packages/theme/theme.css` and `packages/svelte-ui/components.json`.
- Write a custom component only when no primitive or composition of primitives covers the need. Build it from UI SDK (`@ui-sdk/svelte`, see the `ui-sdk` skill), not from bits-ui, and style it with the theme tokens.
- Component limits (one primary `Button` per file, maximum text length) live in `packages/svelte-ui/limits.json`; the `yomi/component-limits` rule in `packages/eslint-plugin` enforces them.
- A component more than one app can use goes in `packages/svelte-ui`; a component only one app uses stays in that app.
- `packages/theme` is framework-free CSS shared by every UI package; components for another framework get their own package (for example `react-ui`).

## Engine

- Each pipeline stage is a folder under `packages/engine/src/`. Apps reach the engine only through its public exports.
- Every model path has a WASM fallback for when WebGPU is missing or lacks an operator.

## Extension (MV3)

- Bundle every JavaScript and WASM file, including the ONNX Runtime `.wasm` and `.mjs` files. Only model weights are downloaded at runtime.
