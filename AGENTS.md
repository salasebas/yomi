# Yomi — Manga Translator

Read `docs/architecture.md` before changing the pipeline, package layout, model loading, or storage.

## Local-first

Keep images, detection, OCR, cleanup, and rendering on the device. Yomi has no backend. Only download pinned weights and, when the reader configures a provider, send it dialogue and series context.

## Stated facts

Before committing, search for changed names and old values. Update every affected measurement, model, feature, command, and issue status in the same change. Check `docs/`, READMEs, `AGENTS.md`, `apps/web/src/landing`, and `apps/web/src/components/landing`.

Use Conventional Commits for commits and PRs.

## UI

Read `DESIGN.md` first.

- Compose shadcn-svelte primitives from `packages/svelte-ui`. Use variants and `packages/theme/theme.css`.
- Keep registry files in `packages/svelte-ui/src/components/ui` intact. Change tokens or `packages/svelte-ui/components.json`.
- When primitives cannot cover a need, use `@ui-sdk/svelte` and theme tokens. Follow the `ui-sdk` skill. Avoid bits-ui.
- Keep app-specific components in their app. Share components in `packages/svelte-ui` or, for engine consumers, `packages/reader`.
- Keep `packages/theme` framework-free. Give each framework its own component package.

## Engine

- Give each stage a folder in `packages/engine/src/`. Apps use public exports only.
- Run each ONNX model on its fastest measured backend and support WASM alone. Record measurements in `docs/architecture.md`. Offer the local LLM only with WebGPU.
- Pin models to Hugging Face commits. Verify SHA-256 before use.

## Extension (MV3)

Run models in the offscreen document. The service worker routes messages and captures the visible tab. The content script finds images, handles area selection, and draws translations.

Bundle all JavaScript and WASM, including ONNX Runtime's `.wasm` and `.mjs` and every WebLLM model library. Download only weights at runtime.

## Dev servers

After changes, leave the web server running and share its URL. Run browser checks headlessly. Open or focus a browser window only when the user explicitly asks.

- In `apps/web`, run `bunx astro dev --background` on port 4321 or the next free port. Verify with `bunx astro dev status`. Stop with `bunx astro dev stop`.
- Run `bun run dev` in `apps/extension` only when the user asks to launch Chrome with the extension.
