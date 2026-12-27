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

## Try it

1. Run `bun run --filter @yomi/web dev` and open the [playground](http://localhost:4321/playground).
2. Hover over an image and click **Translate**. The first run downloads 163 MB with WebGPU or 193 MB without it. AOT-GAN adds 23 MB as needed. Qwen3 adds 2.3 GB.
3. For a canvas or background, press `Alt+Shift+Y` and drag. Repeat with `Alt+Shift+L`. Edit shortcuts at `chrome://extensions/shortcuts`.

Turn off **Enable Yomi** to test the playground reader. This pauses the extension in every tab.

## Measure translation latency

To compare all three on-device translators, use stable Chrome on a Mac with WebGPU. Run these commands in `apps/extension`. The [benchmark](../../docs/benchmark.md#extension) needs no API key or dev server.

```sh
PAGES=1 ROUNDS=1 bun run bench:translation
bun run bench:translation
```

The first command checks one page. The second runs six rounds on 15 pages. The dedicated profile in `node_modules/.cache/benchmark-profile` keeps downloaded models but resets settings, translations, and history.

Playwright replaces `.output/benchmark/` on each run. Its test subdirectory contains `environment.json` for model availability, `runs.csv` for calls, and `summary.csv` for medians and ranges. Keep these files local.

If a translation fails, the benchmark finishes the rounds and exits with an error. It reopens only pages saved during successful warm runs. To test the report without models, run `bun run playwright test tests/benchmark/results.spec.ts --output=.output/benchmark-checks`.

## Measure extension resources

Run `RESOURCES=1 ROUNDS=5 bun run bench:translation` in `apps/extension`. It measures idle, cold, warm and saved pages, a long strip and a five-page chapter. Use `runs.csv` to reproduce the [results](../../docs/benchmark.md#extension-resources).

To include an API provider, configure Yomi in the benchmark profile and add `BENCH_API=1`. This sends dialogue and series context to the provider and may incur charges.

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
