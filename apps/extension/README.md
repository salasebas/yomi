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

## Develop in Chrome

`bun run --filter @yomi/extension dev` opens a regular Chrome window and reloads Yomi on changes. Each checkout keeps its own profile in `apps/extension/.wxt/chrome-data`. On each launch, WXT turns on **Developer mode** and **Allow in Incognito** for Yomi in that profile.

To share uBlock Origin Lite across checkouts, download the Chromium ZIP from the [official releases](https://github.com/uBlockOrigin/uBOL-home/releases). Extract it so the manifest is at `~/.yomi/ubol/manifest.json`. Restart WXT. Each profile keeps its own filter settings.

Chrome Web Store updates do not apply to this unpacked copy. To update it, replace the folder with a newer release and restart WXT.

## Try it

Run the website and open its playground, which has Japanese pages at several sizes and qualities, embedded the ways real sites embed them:

```sh
bun run --filter @yomi/web dev
```

Open `http://localhost:4321/playground`, hover over a page and press Translate. The first translation downloads the models: about 163 MB with WebGPU and 193 MB without. AOT-GAN adds 23 MB the first time a page has text over artwork, and the local model 2.3 GB.

For the canvas and background image cases, open the popup and choose **Select area**, or press `Alt+Shift+Y`, then drag over the page. `Alt+Shift+L` translates the last area again. Change the shortcuts at `chrome://extensions/shortcuts`.

The popup's **Read a file** opens a page that reads a folder of images, a ZIP or CBZ archive, or a PDF from your device and translates it ahead of you.

The popup's **Enable Yomi** switch pauses translation on every site; the files page still translates. Turn it off to use the Playground's built-in reader, then turn it on to resume the extension.

## Test the popup and the files page

Start the web dev server on port 4321 and build the extension. From `apps/extension`, run these commands to check the global switch, the shared colors, the buttons over images, the popup's settings and setup steps, the sections of Settings, the **Translate this page** button and the shortcuts with an isolated browser profile. Playwright cannot press an extension's shortcut, so the test fires that event in the service worker.

```sh
bun run playwright install chromium
bun run playwright test tests/popup.spec.ts --output=.output/test-results
```

`tests/files.spec.ts` opens a CBZ, a folder and PDFs on the files page and needs only the build:

```sh
bun run playwright test tests/files.spec.ts --output=.output/test-results
```

## Capture the store images

The Chrome Web Store screenshots in `store-assets/` come from the built extension translating `store-assets/manga-page.jpg`. Capture them again when the buttons over images or the settings change. The run needs WebGPU, so it runs only on a machine with a GPU, not in CI.

1. Build the extension, as in [Build and load it](#build-and-load-it).
2. From `apps/extension`, install Chromium for Playwright and run the capture.

   ```sh
   bun run playwright install chromium
   bun run store-assets
   ```

The run keeps its Chromium profile in `node_modules/.cache/store-assets-profile`. The first run downloads Qwen3 4B, 2.3 GB, and the other models. Each run clears the saved translations first, so the screenshots show what the current engine produces. Look at each image before you commit it: the local model can word a bubble differently from one run to the next.

## Release a version

release-please reads the Conventional Commit titles merged into `main` and keeps a release pull request open. That pull request sets the next version in `package.json` and `apps/extension/package.json` and adds the changes to `CHANGELOG.md`. Before 1.0.0, `feat` and `fix` raise the patch version and a breaking change raises the minor version.

1. Merge the release pull request. The `Release` workflow tags `v<version>`, publishes a GitHub release and attaches `yomi-chrome.zip` to it. The website's download button links to that file in the latest release.
2. The same workflow uploads that zip to the Chrome Web Store and submits it for review, once [publishing is set up](#publish-to-the-chrome-web-store). Chrome publishes the version when the review passes.
3. If the listing text, the images or the privacy answers changed since the last release, copy them from [docs/store-listing.md](../../docs/store-listing.md) to the dashboard.

`bun run --filter @yomi/extension zip` builds the same zip locally. Only `wxt dev` puts the manifest `key` in the extension, because the Chrome Web Store rejects a new item whose manifest has one.

## Publish to the Chrome Web Store

The `chrome-web-store` job in `.github/workflows/release.yml` runs `wxt submit` with version 2 of the [Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api). It is skipped until the repository variable `CHROME_EXTENSION_ID` exists. If an earlier version is still in review, the job cancels that review and submits the new version instead.

The repository needs this setup once. GitHub signs in to Google with [Workload Identity Federation](https://github.com/google-github-actions/auth#indirect-wif), so there is no key to store. Run this in [Cloud Shell](https://shell.cloud.google.com) with a Google Cloud project selected. Only workflows on this repository's `main` branch can use the service account.

```sh
PROJECT_ID=$(gcloud config get-value project)
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
ACCOUNT="yomi-store@$PROJECT_ID.iam.gserviceaccount.com"
POOL="projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github"

gcloud services enable chromewebstore.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
gcloud iam service-accounts create yomi-store
gcloud iam workload-identity-pools create github --location=global
gcloud iam workload-identity-pools providers create-oidc yomi \
  --location=global --workload-identity-pool=github \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id' \
  --attribute-condition="assertion.repository_id == '1482819216' && assertion.ref == 'refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding "$ACCOUNT" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/$POOL/attribute.repository_id/1482819216"

echo "CHROME_SERVICE_ACCOUNT=$ACCOUNT"
echo "GOOGLE_WORKLOAD_IDENTITY_PROVIDER=$POOL/providers/yomi"
```

1. In the [dashboard](https://chrome.google.com/webstore/devconsole), add the service account's email under **Account**. A publisher can have [only one](https://developer.chrome.com/docs/webstore/service-accounts).
2. Add four repository variables with `gh variable set <name>`: the two that the script prints, `CHROME_PUBLISHER_ID` from the dashboard's **Account** page and, last, `CHROME_EXTENSION_ID`, which is `jndkeichgpdcjkbfhcklkgepojmbcjba`.

A version that adds a permission also needs that permission's justification in the dashboard's **Privacy** tab, which asks for it once the package is uploaded. For such a version, upload the zip in the **Package** tab, fill in the justification and submit it by hand.

If the job fails, fix the cause and choose **Re-run failed jobs** on the workflow run. The release and its zip stay as they are.

## Where things are

| Path                            | Runs in                                                                                                                                                               |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/entrypoints/content/`      | Every page: finds manga images, shows the Translate button, lets the reader select an area and draws the translation.                                                 |
| `src/entrypoints/background.ts` | The service worker: creates the offscreen document, opens the settings, handles the right-click menu and shortcuts, and captures the visible tab.                     |
| `src/entrypoints/offscreen/`    | The offscreen document: fetches images, runs every model one image at a time, and draws downloads.                                                                    |
| `src/entrypoints/popup/`        | Toolbar popup: global pause, language, translator, translation of the open page or its site, setup steps, Select area and the shortcuts.                              |
| `src/entrypoints/options/`      | Settings, in a sidebar: onboarding, translators, the glossary and translation notes, buttons and sites, lettering, shortcuts, history, models and saved translations. |
| `src/entrypoints/files/`        | The files page: opens a volume from the device and reads it with the shared reader.                                                                                   |
| `src/lib/`                      | Settings, messages between contexts, what each translator still needs, and components the popup and settings share.                                                   |
| `src/lib/volume/`               | Opening a folder, a ZIP or CBZ archive, or a PDF as a volume of pages.                                                                                                |
| `modules/model-libraries.ts`    | Build step that downloads, verifies and bundles each WebLLM model library.                                                                                            |
| `modules/pdfjs.ts`              | Build step that copies PDF.js's worker, image decoders and character maps into the extension.                                                                         |

Each pipeline stage records a User Timing measure (`yomi:detect`, `yomi:read`, `yomi:translate`, `yomi:clean`). To see them, open `chrome://extensions`, choose "Inspect views: offscreen.html" under Yomi, and record in the Performance panel.
