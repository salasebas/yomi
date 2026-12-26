# Yomi extension

Run commands from the repository root unless a section says otherwise.

## Build and load it

```sh
bun install
bun run --filter @yomi/extension build
```

The build verifies the pinned WebLLM library by SHA-256. At `chrome://extensions`, enable **Developer mode**, select **Load unpacked**, and choose `apps/extension/.output/chrome-mv3`.

## Develop in Chrome

Run `bun run --filter @yomi/extension dev`. WXT reloads changes and enables developer mode and incognito access in `apps/extension/.wxt/chrome-data`.

Optional uBlock Origin Lite setup: extract the [Chromium release](https://github.com/uBlockOrigin/uBOL-home/releases) to `~/.yomi/ubol/manifest.json` and restart WXT. Replace the folder to update it. Checkouts share the files but keep separate filter settings.

## Verify Gemini Nano

Use the same Chrome profile for the page and the extension. Check `chrome://version` for `--disable-component-update`. Omit that flag and keep OptimizationHints enabled, as [Yomi's Chrome launcher](dev-chrome.ts) does. In Settings, download Gemini Nano and the Japanese-to-Spanish pack. Check the pack on each origin. Chrome required a separate click in the extension after the page could translate.

1. Check [Prompt API availability](https://developer.chrome.com/docs/ai/prompt-api) with `samplingMode: 'most-predictable'`, text inputs in `['es', 'ja']`, and text output in `['es']`. Wait for `available` before measuring translation.
2. After restarting Chrome, time the first check inside `prepareNano`. Observe the original availability promise past Yomi's three-second deadline. Time session creation and the prompt separately.
3. Translate `こんにちは、元気ですか？` with the returned function. Call `prepareNano` again for the same page and text to bypass the reader cache. Record the result callback and count calls to `LanguageModel.prototype.prompt`. Compare with a direct `Translator` call from Japanese to Spanish.
4. Repeat in the other context. For reader measurements, use **Retranslate** and count only fresh results with `provenance.actual === 'nano'`. Report Chrome fallbacks separately.

### Live checks for [#125](https://github.com/salasebas/yomi/issues/125)

Google Chrome 159.0.8154.113 on macOS 26.7.3 ran the same synthetic greeting in two fresh profiles. With component updates disabled, both availability calls were still pending at the end of a 49-second observation. Yomi stopped waiting after three seconds each time. With updates enabled, Chrome returned `downloadable` after 233 ms and 0.2 ms. Neither profile had the fallback pack.

In a separate profile with Nano installed, the first offscreen check after restart returned `available` in 1.41 seconds. Session setup reached the separate 30-second limit before any prompt. The pack needed setup, so Yomi reported a setup error. A fresh attempt reached Nano. On a page in another run, session creation took 18.74 seconds and the prompt took 0.90 seconds.

Five warm requests per context in the same profile each issued a fresh prompt. All ten reported `actual: 'nano'` and returned "Hola, ¿cómo estás?". Direct Chrome translation returned "Hola cómo estás?" in both contexts.

| Context                      | Median availability, range (ms) | Median Nano elapsed time, range (ms) |
| ---------------------------- | ------------------------------- | ------------------------------------ |
| Extension offscreen document | 0.16 (0.13 to 0.18)             | 580 (567 to 1,071)                   |
| Local page                   | 0.20 (0.20 to 0.30)             | 690 (625 to 845)                     |

The [engine tests](../../packages/engine/src/translation/nano.test.ts) simulate delayed, stalled, rejected, and unavailable checks, a missing pack, and cancellation. The live checks did not reproduce a late success after the availability deadline.

## Try it

1. Run `bun run --filter @yomi/web dev` and open the [playground](http://localhost:4321/playground).
2. Hover over an image and click **Translate**. The first run downloads 163 MB with WebGPU or 193 MB without it. AOT-GAN adds 23 MB as needed. Qwen3 adds 2.3 GB.
3. For a canvas or background, press `Alt+Shift+Y` and drag. Repeat with `Alt+Shift+L`. Edit shortcuts at `chrome://extensions/shortcuts`.

Turn off **Enable Yomi** to test the playground reader. This pauses the extension in every tab.

## Test the popup

Build the extension and start the site on port 4321. From `apps/extension`, run the isolated popup and settings tests. Playwright triggers shortcuts through the service worker.

```sh
bun run playwright install chromium
bun run playwright test tests/popup.spec.ts --output=.output/test-results
```

## Capture the store images

After changing image controls or settings, rebuild and run these commands in `apps/extension` on a WebGPU device.

```sh
bun run playwright install chromium
bun run store-assets
```

The test profile at `node_modules/.cache/store-assets-profile` keeps models but clears translations. Review each screenshot in `store-assets/` before committing. Qwen3 can vary the wording.

## Release a version

Release Please updates both package versions and the changelog from Conventional Commits. Before 1.0, features and fixes bump the patch. Breaking changes bump the minor version.

1. Merge the release PR. GitHub Actions tags `v<version>` and attaches `yomi-chrome.zip` to the release for the website.
2. Once [configured](#publish-to-the-chrome-web-store), the workflow submits the ZIP for review. Chrome publishes approved versions.
3. Update the [store listing](../../docs/store-listing.md) manually when text, screenshots, or privacy answers change.

Build the ZIP locally with `bun run --filter @yomi/extension zip`. Only development builds include the manifest `key`.

## Publish to the Chrome Web Store

The `chrome-web-store` job uses [API v2](https://developer.chrome.com/docs/webstore/using-api) through `wxt submit`. Setting `CHROME_EXTENSION_ID` enables the job. A new submission cancels any pending review.

In [Cloud Shell](https://shell.cloud.google.com), select a project and configure [Workload Identity Federation](https://github.com/google-github-actions/auth#indirect-wif) once. Only this repository's `main` workflows can use the account.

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

For new permissions, upload the ZIP in **Package**, justify each permission in **Privacy**, and submit manually. After fixing a workflow failure, choose **Re-run failed jobs** to reuse the release ZIP.

## Where things are

See [where each part runs](../../docs/architecture.md#where-each-part-runs). Entry points live in `src/entrypoints/`, shared settings and messages in `src/lib/`, and the library build step in `modules/model-libraries.ts`.

For [timings](../web/tests/README.md#measure-translation-latency), open `chrome://extensions`, inspect Yomi's **offscreen.html**, and record in **Performance**.
