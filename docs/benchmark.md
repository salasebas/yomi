# How long does a manga page take?

**MacBook Pro · Apple M5 Pro · 18 CPU cores · 48 GB unified memory**

## Extension

With the models loaded, Chrome showed the full page fastest on all 15 images. [Cleanup](https://github.com/salasebas/yomi/issues/112) took longest on eight pages, [OCR](https://github.com/salasebas/yomi/issues/111) on six, and [detection](https://github.com/salasebas/yomi/issues/110) on one. Translation took longest for [Gemini Nano](https://github.com/salasebas/yomi/issues/114) and [Qwen3 4B](https://github.com/salasebas/yomi/issues/108).

The [extension benchmark](../apps/extension/README.md#measure-translation-latency) ran six rounds in Chrome 159 on December 26, 2026. It measured fixed Japanese text and complete image jobs separately, clearing series history before each call. Cold runs restarted Chrome with the models on disk. Warm runs reused the session.

Tojime 004, Japanese to Spanish. Times are median seconds from the click to the canvas draw. The range covers warm page times. [Resource measurements](https://github.com/salasebas/yomi/issues/101) cover Chrome processes on warm runs, one job at a time.

| Mode        | Cold page | Warm first bubble | Warm page |  Warm range | CPU (s) | Peak RSS (GiB) |
| ----------- | --------: | ----------------: | --------: | ----------: | ------: | -------------: |
| Chrome      |      1.25 |              0.71 |      0.71 |   0.70–0.78 |    1.83 |           2.40 |
| Gemini Nano |     16.66 |              4.63 |      4.63 |   4.45–5.96 |    3.52 |           2.59 |
| Qwen3 4B    |     13.96 |              1.91 |     10.81 | 10.18–13.54 |    5.48 |           3.44 |
| Saved       |         — |              0.20 |      0.20 |   0.19–0.21 |    0.15 |           2.70 |

Of 666 calls, 654 completed. Chrome answered 19 requests after Nano failed validation. Qwen3 hit the output limit twice on 12 calls, nine on Death Note and three on Dragon Ball.

All 90 saved pages matched the original text, positions, and patches. OCR differed from the seven annotated pages by 25 edits across 1,257 characters. In Balloon Dream 009, all three translators changed the meaning of a question about who would use the camera.

In a [Chrome WebGPU test](https://github.com/salasebas/yomi/blob/468bf41fc760f0cdd45d954eecf511bf46d8abe8/docs/chrome-dialogue.md), the first Spanish bubble on the Tojime strip appeared in 1.28 s instead of 1.97 s. The page still took 2 s. Changes to line breaks, punctuation, and glossary markers sometimes distorted meaning.

<details>
<summary>Warm results by page</summary>

Median seconds for direct answers. Counts show when fewer than six attempts succeeded. Chrome and Nano displayed the whole page at once in this run.

| Page                       | Regions | Chrome |          Nano |   Qwen3 first |     Qwen3 full | Saved |
| -------------------------- | ------: | -----: | ------------: | ------------: | -------------: | ----: |
| Tojime 004                 |      17 |   0.71 |          4.63 |          1.91 |          10.81 |  0.20 |
| Tojime 007                 |      17 |   0.75 |          5.56 |          1.96 |          11.52 |  0.21 |
| Balloon Dream 009          |      17 |   0.87 |          5.02 |          2.30 |          12.46 |  0.22 |
| Tencho Isoro 020, JPEG     |      13 |   0.60 |          4.35 |          1.60 |           8.98 |  0.19 |
| Tojime strip 009–011       |      27 |   1.97 |          9.50 |          3.61 |          19.61 |  0.93 |
| One Piece, color           |       4 |   0.48 |          1.67 |          1.06 |           4.04 |  0.25 |
| Dandadan                   |      12 |   0.55 |          4.06 |          1.54 |          13.80 |  0.17 |
| Golden Wind                |      17 |   1.06 |    — (0 of 6) |          2.50 |          16.46 |  0.49 |
| One Piece, black and white |       6 |   0.55 |          2.04 |          1.32 |           5.58 |  0.29 |
| Death Note                 |       8 |   0.66 |          3.80 | 1.78 (2 of 6) | 60.71 (2 of 6) |  0.32 |
| Dragon Ball                |       6 |   0.63 |          3.05 | 1.35 (5 of 6) |  6.95 (5 of 6) |  0.33 |
| Witch Hat Atelier          |       2 |   0.34 |          1.19 |          1.21 |           3.65 |  0.13 |
| Solo Leveling              |       4 |   0.53 |          3.01 |          1.76 |           6.17 |  0.24 |
| Boureisougi 017            |      13 |   0.60 |          4.44 |          1.59 |           9.94 |  0.17 |
| Rasetugari 039             |      12 |   0.67 | 4.26 (4 of 6) |          1.63 |          11.33 |  0.28 |

</details>

## Extension resources

Keep [#51](https://github.com/salasebas/yomi/issues/51) at one active page until we test a device with less RAM. The [benchmark](../apps/extension/README.md#measure-extension-resources) completed 120 translations and 10 saved views without WebGPU device loss. Chrome handled 15 rejected Nano requests.

Five-page chapter, median and range over five rounds in Chrome 159 with four ONNX threads. RSS can count shared memory twice. WebGPU figures cover Yomi's buffers only.

| Translator                |             CPU (s) |   Peak RSS (MiB) | Peak WebGPU buffers (MiB) |
| ------------------------- | ------------------: | ---------------: | ------------------------: |
| Chrome                    | 14.62 (14.11–15.45) | 3348 (3262–3543) |                       909 |
| Nano with Chrome fallback | 35.57 (33.88–38.77) | 4016 (4005–4032) |                       909 |
| Qwen3 4B                  | 44.88 (43.03–49.40) | 4485 (4452–4558) |                      4073 |

[Full measurements and limitations](https://github.com/salasebas/yomi/blob/397234befe6a3c1cbfda45686bc9f34eecb143ab/docs/benchmark.md#extension-resources)

## Dialogue meaning and tone

GPT-6.3 Astra and Claude Opus 5.6 independently checked anonymous English and Spanish translations against the Japanese and artwork. Both flagged the groups counted below. One run **without series history** cannot rank translators reliably. Model variation can also affect OCR comparisons.

| Translator  | Groups with errors (lower is better) | New errors with OCR instead of fixed text                |
| ----------- | -----------------------------------: | -------------------------------------------------------- |
| Chrome      |                             16 of 32 | None                                                     |
| Qwen3 4B    |                             17 of 32 | Sister's parental role in both languages                 |
| Gemini Nano |                             21 of 32 | Film advance, misplaced savings, and who takes the photo |

Chrome answered four rejected Nano requests. The table excludes those cases for everyone. Across all 108 groups, both reviewers flagged 58. They disagreed on severity in 8 and only on labels in 26.

OCR found all 42 annotated regions, with three text differences, one extra inscription, and 14 reversed pairs. [Review details](https://github.com/salasebas/yomi/pull/129) include error counts by category and a separate check with series history.

Run the [48-call benchmark](../apps/extension/tests/benchmark/quality.spec.ts) in `apps/extension` with stable Chrome and WebGPU.

```sh
bun run wxt build --mode benchmark
bun run playwright test tests/benchmark/quality.spec.ts --output=.output/quality
```

Give reviewers only `review.json`, `crop.jpg`, and the named [OpenMantra pages](../apps/web/public/samples/LICENSES.md#openmantra). Score Balloon Dream 008 line 12 alone and in context, 009 lines 6, 10, 13–14, and Boureisougi 017 lines 3–5, 8, 9–10, 11–13.

Match by content. Exclude OCR and order errors. Accept equivalent phrasing. Label each error once. Count reversals, invented participants, omissions, wrong bubbles, other distortions, and tone changes at most once per category per group. Score awkward wording separately. Reveal `key.json` last and credit `actual`.

## Playground

Qwen3 4B translated Japanese into Spanish on the device. On Tojime 004, the first bubble reached the reader in **3.17 s**. The full page took **15.62 s** with the model loaded and **0.30 s** from storage.

### Time to read

![Time to first bubble and final draw for five warm pages](benchmark.svg)

<details>
<summary>Exact times and saved pages</summary>

Seconds, median of 5 runs per image. The range covers warm page times. The strip combines three pages.

| Image                | Texts | First bubble | Warm page |  Warm range | Saved page |
| -------------------- | ----: | -----------: | --------: | ----------: | ---------: |
| Tojime 004           |    17 |         3.17 |     15.62 | 14.27–18.80 |       0.30 |
| Tojime 007           |    17 |         4.62 |     11.77 | 11.57–13.27 |       0.28 |
| Balloon Dream 009    |    17 |         4.04 |     17.08 | 16.89–17.99 |       0.30 |
| Tencho Isoro 020     |    13 |         2.94 |     12.41 | 11.89–13.28 |       0.26 |
| Tojime strip 009–011 |    27 |         8.81 |     23.11 | 22.19–25.80 |       1.20 |

A fresh session took 20.81 s for Tojime 004 (range 20.29–24.80 s). Model files were already on disk.

</details>

### Where the time went

Tojime 004, median milliseconds. A dash means the step did not run.

| Step                       |    Cold |    Warm | Saved |
| -------------------------- | ------: | ------: | ----: |
| Queue                      |     0.0 |     0.0 |   0.0 |
| Look up text and positions |       — |       — |   8.7 |
| Prepare Qwen               |  3242.3 |    57.8 |     — |
| Open image                 |     7.0 |     7.0 |   7.4 |
| Detect text                |   777.8 |   883.9 |     — |
| Read Japanese              |   913.0 |   979.1 |     — |
| Translate dialogue         | 15501.9 | 13752.1 |     — |
| Restore artwork            |  1244.9 |   268.8 | 246.0 |
| Save result                |     0.6 |     0.9 |     — |
| Decode and draw            |     5.3 |     3.4 |   3.2 |

Translation and restoration overlap. Translation took longer on every warm page. On saved pages, restoring the artwork took longer than retrieving the text. The total includes initialization and encoding outside the stage timers. The runner received one job at a time, so this test excludes reader queue delays.

<details>
<summary>Machine load and measurement limits</summary>

| Round | Benchmark (s) | Sample window (s) | CPU time (s) | Mean CPU cores | Peak RSS (GiB) | Samples |
| ----- | ------------: | ----------------: | -----------: | -------------: | -------------: | ------: |
| 1     |        106.66 |            107.80 |        75.35 |           0.70 |           4.86 |     398 |
| 2     |        114.00 |            114.91 |        84.24 |           0.73 |           4.10 |     431 |
| 3     |        101.80 |            102.13 |        93.38 |           0.91 |           4.12 |     390 |
| 4     |        100.11 |            100.55 |        64.86 |           0.65 |           3.63 |     376 |
| 5     |        103.90 |            104.62 |        67.09 |           0.64 |           3.32 |     396 |

The sampler read macOS `ps` counters for the isolated browser and its direct children about four times per second. CPU time divided by elapsed time estimates busy cores. The window includes clicking and polling. Summed resident memory can count shared pages twice. Other workloads were active. GPU memory and utilization were not measured.

</details>

### Reproduce

[Run the benchmark](../apps/web/tests/README.md#measure-translation-latency) with WebGPU and one WASM thread. Reload between rounds. This run used headless Chrome for Testing 159.0.8154.59 on December 26, 2026. Chrome for Testing could not install the language pack. We downloaded the pinned image and Qwen weights directly with Yomi’s model loader and used **Measure Qwen3 4B**. Each round started with fresh sessions, then processed five warm and five saved pages.

All 55 jobs completed. Saved text, positions, and patch hashes matched their warm results. The first bubble timer ends at delivery. Page timing ends at the final canvas draw, before compositing. These measurements cover the playground. They do not establish a safe concurrency limit for the extension.

[Raw timings and hashes](benchmark.csv) · [Resource investigation](https://github.com/salasebas/yomi/issues/101) · [Page concurrency](https://github.com/salasebas/yomi/issues/102)
