# Yomi — Manga Translator

A Chrome MV3 extension (`apps/extension`) that translates manga images in place on any website with `packages/engine`, plus a landing page (`apps/web`, Astro). Read `docs/architecture.md` before changing the pipeline, the package layout, or how models are loaded and stored.

## Local-first

Images never leave the user's device: detection, OCR, text removal and rendering always run locally. There is no backend. The only network traffic is downloading pinned model weights and, when the user configured their own API key, sending bubble text to that provider.

## Stated facts

A change that alters a fact the repo states elsewhere updates every statement of it in the same change. Facts include a measurement, a model, a feature, a command, or an issue's state. Statements live in `docs/`, the READMEs, `AGENTS.md`, and the landing page (`apps/web/src/landing` and `apps/web/src/components/landing`). Before you commit, search the repo for the old value and for the names the change touches, and leave no stale copy.

## Commits and pull requests

Title every commit and pull request as a Conventional Commit, `type(scope): summary`. release-please builds the next version and `CHANGELOG.md` from the titles merged into `main`, and a squash merge keeps the title.

- `feat`, `fix` and `perf` reach the changelog and start a release. Use them for changes a user notices; use `refactor`, `docs`, `test`, `build`, `ci` or `chore` for the rest.
- The scope names the app or package the change touches: `extension`, `web`, `engine`, `reader`, `svelte-ui`, `theme`. Leave it out when the change spans several.
- Mark a breaking change with `!` after the scope, as in `feat(engine)!: …`.
- The summary is lowercase and says what the user gets: `perf(engine): read manga text 9 times faster with a cached OCR decoder`.

## UI

Read `DESIGN.md` before changing any interface.

- Primitives first: build every Svelte interface from the shadcn-svelte primitives in `packages/svelte-ui`, composed and styled through their variants and the theme tokens in `packages/theme/theme.css`.
- Components in `packages/svelte-ui/src/components/ui` stay as the shadcn-svelte registry generates them. Change their look through `packages/theme/theme.css` and `packages/svelte-ui/components.json`.
- Write a custom component only when no primitive or composition of primitives covers the need. Build it from UI SDK (`@ui-sdk/svelte`, see the `ui-sdk` skill), not from bits-ui, and style it with the theme tokens.
- A component more than one app can use goes in `packages/svelte-ui`, or in `packages/reader` when it needs the engine; a component only one app uses stays in that app.
- `packages/theme` is framework-free CSS shared by every UI package; components for another framework get their own package (for example `react-ui`).

## Engine

- Each pipeline stage is a folder under `packages/engine/src/`. Apps reach the engine only through its public exports.
- Each ONNX model runs on the backend measured fastest for it and also runs on WASM alone, for devices without WebGPU; `docs/architecture.md` records the measurements. The local LLM is the exception: it runs only on WebGPU and is not offered without it.
- Pin every model to a Hugging Face commit and verify its SHA-256 before use.

## Extension (MV3)

- Models run in the offscreen document. The service worker only routes messages; the content script only finds images and renders.
- Bundle every JavaScript and WASM file, including ONNX Runtime's `.wasm` and `.mjs` files and each WebLLM model library. Only model weights download at runtime.

## Dev servers

When you finish a change, start this checkout's web app and extension so the user can try them, and give the user the web URL. Both keep running after your task ends.

- Web: `bunx astro dev --background` in `apps/web`, on port 4321 or the next free one. Check it with `bunx astro dev status` and stop it with `bunx astro dev stop`.
- Extension: `bun run dev` in `apps/extension`. WXT opens Chrome with the extension loaded and reloads it on changes. The profile lives in `apps/extension/.wxt/chrome-data`, so models download once per checkout.
