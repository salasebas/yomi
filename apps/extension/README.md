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

Run the image workload on each Mac, including the one with less memory. Close other heavy workloads first. Save the reports outside `.output/benchmark/` before the next run.

```sh
RESOURCES=1 ROUNDS=5 bun run bench:translation
```

Chrome restarts for each translator and round. The benchmark takes a one-second idle sample, translates Tojime 004 twice, then translates a three-page strip. It appends the five [PPC comics](../web/public/samples/LICENSES.md#personal-information-protection-commission-manga) to one tab as a short chapter. Each click keeps the preceding pages and series context. The first available translator also reopens saved pages. This workload ignores `PAGES`.

To include a provider, open the dedicated profile after the first benchmark exits.

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --user-data-dir="$PWD/node_modules/.cache/benchmark-profile"
```

Load `.output/chrome-mv3-benchmark` as an unpacked extension in `chrome://extensions`. Configure Yomi's API connection in Settings and quit that Chrome instance. Run the command again with `BENCH_API=1`. This sends dialogue and series context to that provider and can incur charges. The report records its name and model. A missing configuration stops the run.

Use `runs.csv` to reproduce the [published table](../../docs/benchmark.md#extension-resources). It combines chapter pages and includes fallbacks under the selected translator. The per-page medians, minima and maxima in `summary.csv` separate direct answers from fallbacks. Check errors, fallbacks, retries and sample counts before comparing results. A blank means the measurement does not apply. A counter reads `unavailable` when its module has not loaded or the browser or model does not expose the value. Only Qwen3 reports output tokens and length stops. Check that successful Qwen3 images have both WASM counters after upgrading model libraries.

| Columns                                            | What they measure                                                                                                                                                                                                                 |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cpuMs`, `startMiB`, `peakMiB`, `endMiB`           | Chrome process CPU time and summed RSS sampled at the boundaries and every 250 ms. Shared pages can count twice.                                                                                                                  |
| `gpuProcessPeakMiB`                                | Peak RSS of Chrome's GPU process, already included in browser RSS.                                                                                                                                                                |
| `onnxThreads`, `onnxMiB`, `xgrammarMiB`            | ONNX Runtime thread setting and each WASM linear memory's capacity at the end of the job.                                                                                                                                         |
| `gpuBufferPeakMiB`, `gpuBufferEndMiB`              | Peak and final sizes of live WebGPU buffers in the offscreen document. These include reused buffers and exclude textures, driver overhead and allocations internal to Chrome's translators. Garbage collection can delay release. |
| `settledMiB`, `retainedMiB`, `gpuBufferSettledMiB` | RSS, its change since idle and live buffer size one second after leaving the image or the entire chapter. This includes loaded models.                                                                                            |
| `deviceLosses`                                     | Unexpected WebGPU device losses since Chrome started. Any loss fails the run after the reports are written.                                                                                                                       |

Keep these counters separate. WASM capacity and requested buffer bytes do not measure physical residency.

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
