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

<details>
<summary>Warm results by page</summary>

Median seconds for direct answers. Counts show when fewer than six attempts succeeded. Chrome and Nano display all text at once.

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

Keep [#51](https://github.com/salasebas/yomi/issues/51) at one active image per offscreen document until the same workload runs on a lower-memory device. Queue URLs for later pages. Leave decoding, OCR and GPU allocation for the active page. This test measures one page at a time and cannot establish a safe budget for two concurrent pages.

The [resource workload](../apps/extension/README.md#measure-extension-resources) samples Chrome processes and measures allocations inside the MV3 offscreen document. WebGPU buffer peaks cover Yomi's requests. The GPU process RSS includes other browser work. Neither measures physical GPU memory in isolation. The WASM columns report capacity. Retained RSS includes loaded models and caches one second after leaving the reader.

Five rounds in Chrome 159.0.8154.113 on December 26–27, 2026 used WebGPU and four ONNX threads on the M5 Pro above. All 120 translations and 10 saved views finished. No WebGPU device reported an unexpected loss. Chrome answered 15 rejected Nano requests, one on the strip and 14 in the chapter. No Qwen3 request retried. Other workloads ran on the Mac. No lower-memory machine or configured API provider was available.

Each row shows the median and range across five runs for the selected translator, including fallbacks. Cold, warm and saved refer to Tojime 004. The saved view followed the chapter. For the five-page PPC chapter, sum CPU time over the five jobs, take the highest peak in each column and read WASM and retention at the end. A single number means all five values rounded to the same number. A dash means no observation.

<details>
<summary>CPU seconds and memory in MiB</summary>

| Selection and workload |             CPU (s) |         Peak RSS |          ONNX | xgrammar | Peak WebGPU buffers | Retained RSS above idle | Peak GPU process RSS |
| ---------------------- | ------------------: | ---------------: | ------------: | -------: | ------------------: | ----------------------: | -------------------: |
| Chrome, idle           |    0.07 (0.06–0.09) | 1129 (1128–1137) |             — |        — |                   — |                       — |                  106 |
| Chrome, cold           |    3.08 (3.05–3.76) | 2330 (2317–2550) | 236 (230–236) |        — |                 750 |        1329 (1269–1498) |        218 (217–221) |
| Chrome, warm           |    1.92 (1.85–1.95) | 2678 (2589–2861) | 236 (230–283) |        — |                 810 |        1557 (1433–1611) |        227 (223–259) |
| Chrome, strip          |    4.76 (4.48–4.97) | 2989 (2888–3167) | 236 (230–283) |        — |                 840 |        1793 (1746–2094) |        274 (269–284) |
| Chrome, chapter        | 14.62 (14.11–15.45) | 3348 (3262–3543) | 236 (230–283) |        — |                 909 |        2166 (2044–2475) |        298 (289–317) |
| Nano, idle             |    0.07 (0.06–0.08) | 1129 (1127–1131) |             — |        — |                   — |                       — |        106 (106–107) |
| Nano, cold             | 18.25 (14.19–18.99) | 2723 (2714–2749) |           236 |        — |                 750 |        1672 (1472–1705) |        218 (214–247) |
| Nano, warm             |    3.73 (3.69–4.05) | 2886 (2785–2916) | 236 (236–283) |        — |                 810 |        1789 (1676–1812) |        224 (220–257) |
| Nano, strip            |    8.53 (8.21–9.06) | 3194 (3176–3336) | 236 (236–283) |        — |                 840 |        2035 (2019–2299) |        268 (267–282) |
| Nano, chapter          | 35.57 (33.88–38.77) | 4016 (4005–4032) | 236 (236–283) |        — |                 909 |        2833 (2813–2870) |        285 (262–290) |
| Qwen3 4B, idle         |    0.07 (0.06–0.08) | 1130 (1127–1132) |             — |        — |                   — |                       — |        106 (106–107) |
| Qwen3 4B, cold         |  11.64 (9.72–11.94) | 3412 (3390–3474) | 236 (230–236) |      362 |                3915 |        2368 (2352–2427) |        615 (598–618) |
| Qwen3 4B, warm         |    6.15 (5.83–6.53) | 3696 (3658–3758) | 236 (230–236) |      362 |                3973 |        2577 (2562–2638) |        622 (611–656) |
| Qwen3 4B, strip        | 12.16 (10.54–14.43) | 4090 (4068–4165) | 236 (230–236) |      434 |                4006 |        2934 (2923–2992) |        650 (637–681) |
| Qwen3 4B, chapter      | 44.88 (43.03–49.40) | 4485 (4452–4558) | 236 (230–236) |      434 |                4073 |        3262 (3241–3324) |        674 (670–683) |
| Chrome, saved          |    0.17 (0.16–0.21) | 3410 (3291–3719) | 236 (230–283) |        — |                 857 |        2364 (2244–2665) |        265 (255–278) |

</details>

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
