# Yomi extension

The Chrome extension: WXT, Svelte 5 and `@yomi/engine`. Read [docs/architecture.md](../../docs/architecture.md) for how its parts fit together.

## Build and load it

```sh
bun install
bun run --filter @yomi/extension build
```

The build downloads the pinned WebLLM model library once, checks its SHA-256 and bundles it; it fails if the file does not match. Then, in Chrome:

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose Load unpacked and pick `apps/extension/.output/chrome-mv3`.

`bun run --filter @yomi/extension dev` starts WXT's development browser with the extension loaded and reloads it on changes.

## Try it

Run the website and open its playground, which has Japanese pages at several sizes and qualities, embedded the ways real sites embed them:

```sh
bun run --filter @yomi/web dev
```

Open `http://localhost:4321/playground`, hover over a page and press Translate. The first translation downloads the models: about 120 MB with WebGPU and 155 MB without. The local model adds 2.3 GB.

The popup's **Enable Yomi** switch pauses translation across all tabs. Turn it off to use the Playground's built-in reader, then turn it on to resume the extension.

## Test the popup

Start the web dev server on port 4321 and build the extension. From `apps/extension`, run these commands to check the global switch, the shared colors, the **Translate this page** button, and the image menu and shortcuts with an isolated browser profile. Playwright cannot open Chrome's menu or press an extension's shortcut, so the test fires those events in the service worker.

```sh
bun run playwright install chromium
bun run playwright test tests/popup.spec.ts --output=.output/test-results
```

## Where things are

| Path                            | Runs in                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `src/entrypoints/content/`      | Every page: finds manga images, shows the Translate button and draws the translation.                                          |
| `src/entrypoints/background.ts` | The service worker: creates the offscreen document, opens the settings, and sends the image menu and the shortcuts to the tab. |
| `src/entrypoints/offscreen/`    | The offscreen document: fetches images and runs every model, one image at a time.                                              |
| `src/entrypoints/popup/`        | Toolbar popup: global pause, language, translator, per-site auto-translation, translating the open page, and the shortcuts.    |
| `src/entrypoints/options/`      | Settings: onboarding, translator, shortcuts, sites, models and saved translations.                                             |
| `src/lib/`                      | Settings, messages between contexts, and components the popup and settings share.                                              |
| `modules/model-libraries.ts`    | Build step that downloads, verifies and bundles each WebLLM model library.                                                     |

Each pipeline stage records a User Timing measure (`yomi:detect`, `yomi:read`, `yomi:translate`, `yomi:clean`). To see them, open `chrome://extensions`, choose "Inspect views: offscreen.html" under Yomi, and record in the Performance panel.
