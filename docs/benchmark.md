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

## Dialogue meaning and tone

All three translators kept the helium condition in both languages. All three lost the sister's insistence on paying tuition. Chrome turned it into a failure to hear her. Qwen3 reported what she said or what someone heard. Nano said she refused to pay in both Spanish answers and in English with OCR.

On the 32 cases all three answered directly, both reviewers found material errors in 16 for Chrome, 17 for Qwen3 4B, and 21 for Gemini Nano. This single run on selected passages cannot establish an overall winner.

GPT-6.3 Astra and Claude Opus 5.6 independently reviewed shuffled, anonymous answers against the Japanese and the art. No human scored them. Chrome 159.0.8154.113 ran 48 fresh translation calls on December 26, 2026. The three translators received only text from three pages and one crop, in two input conditions, for English and Spanish.

Each reviewer scored 108 groups. Both found a material error in 58. They disagreed on whether the error was material in 8, including whether addressing the sister as "you" invented a listener. In 26 more they agreed on whether the error was material but chose different labels. They gave identical labels to 74 groups.

The first two rows show how often both reviewers found a material error. The remaining rows show counts by category, with Astra first and Opus second. A group can contain several distinct errors.

| Measure                  |  Chrome | Qwen3 4B | Gemini Nano | Chrome after Nano rejection |
| ------------------------ | ------: | -------: | ----------: | --------------------------: |
| Fixed transcript         | 8 of 18 | 10 of 18 |     9 of 16 |                      0 of 2 |
| OCR                      | 8 of 18 | 11 of 18 |    12 of 16 |                      0 of 2 |
| Reversals                |   8 / 8 |    6 / 6 |      10 / 9 |                       0 / 0 |
| Invented participants    |   0 / 8 |    2 / 1 |       0 / 1 |                       0 / 0 |
| Missing text             |   0 / 0 |    5 / 4 |       4 / 4 |                       0 / 0 |
| Broken bubble boundaries |   0 / 0 |    0 / 0 |       4 / 5 |                       0 / 0 |
| Other distortions        |  8 / 10 |  17 / 13 |       8 / 7 |                       0 / 0 |
| Tone                     |   0 / 0 |    0 / 0 |       0 / 0 |                       0 / 0 |
| Awkward wording only     | 12 / 10 |    5 / 5 |       1 / 1 |                       4 / 4 |

The four fallbacks cover the Spanish balloon request on the page and in the crop, with each input. Both reviewers accepted "infla mucho" as awkward but understandable in context.

### Regressions with OCR input

Compare the same group, language, and direct translator. Count a regression when both reviewers flag a material error with OCR but did not both flag one with fixed text. These differences can reflect reading order or model variation even when OCR gets the words right.

- Chrome had no new failures. It still translated winding the film as wrapping it.
- Qwen3 dropped the sister's parental role in English. In Spanish it invented a request for her to take that role. It recovered the English request to Aikawa, whom it had made the beneficiary.
- Nano dropped the film advance and moved the savings into another bubble in English. In Spanish it changed who needed to take the photo.

### What changed before translation

OCR found all 42 annotated regions across the three pages. Three differed from the transcript. Balloon Dream 008 had ポ instead of ボ, 009 lost one dot, and Boureisougi 017 had one って. The fixed transcript repeats it, unlike the art. The crop matched line 12 exactly.

Compared with the transcript, 4 pairs of regions changed order on 008, 3 on 009, and 7 on 017. Count a pair when its two regions appear in reverse order. On 009 the detector also picked up lettering by the camera. The camera question moved to OCR line 11. On 017 the lines about the parents and sister interrupted the tuition discussion.

### Repeat the blind review

Run these commands in `apps/extension` with stable Chrome and WebGPU. The test prepares both language pairs and all three models in the [latency benchmark's dedicated profile](../apps/extension/README.md#measure-translation-latency).

```sh
bun run wxt build --mode benchmark
bun run playwright test tests/benchmark/quality.spec.ts --output=.output/quality
```

The [test](../apps/extension/tests/benchmark/quality.spec.ts) translates the fixed Japanese transcript and the OCR of each image independently. It clears history before each call and bypasses the page cache. Only on-device translators run. Keep the output local unless you choose to share these [OpenMantra samples](../apps/web/public/samples/LICENSES.md#openmantra) for review.

Give each reviewer only `review.json`, `crop.jpg`, and the three original pages named in the file. Check the Japanese against the art first. Record recognition errors and missing, extra, or reordered regions separately. Match OCR by content before scoring. Exclude errors already present in the input.

Score each group once per answer. Numbers start at one in the fixed transcript.

| Page                                                                                | Groups                     | What to check                                                                    |
| ----------------------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------- |
| [Balloon Dream 008](../apps/web/public/samples/ja/openmantra-balloon_dream-008.jpg) | 12, also alone in the crop | Aikawa's name, the honorific, and a request to inflate balloons                  |
| [Balloon Dream 009](../apps/web/public/samples/ja/openmantra-balloon_dream-009.jpg) | 6, 10, 13–14               | Negation, who operates the camera, and the argument across bubbles               |
| [Boureisougi 017](../apps/web/public/samples/ja/openmantra-boureisougi-017.jpg)     | 3–5, 8, 9–10, 11–13        | Who picked whom up, whose savings, who insists on paying, and who cared for whom |

Accept any phrasing that preserves the meaning and tone. A polite equivalent can replace an honorific. Reserve awkward wording for otherwise correct groups. Mark a material error for reversed roles, polarity or intent, an invented participant, missing content, a wrong bubble, another factual distortion, or a change in register such as a request becoming an order. Allow grammatical reordering. Give each defect its most specific label. Count each category at most once per group.

Collect both reviews before opening `key.json`. Match by `id` and credit `actual`. Keep Chrome answers to Nano requests separate from direct calls so a fallback cannot give Chrome two votes.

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
