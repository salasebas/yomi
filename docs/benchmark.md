# How long does a manga page take?

**MacBook Pro · Apple M5 Pro · 18 CPU cores · 48 GB unified memory**

Qwen3 4B translated Japanese into Spanish on the device. On Tojime 004, the first bubble reached the reader in **3.17 s**. The full page took **15.62 s** with the model loaded and **0.30 s** from storage.

## Time to read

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

## Where the time went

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

## Reproduce

[Run the benchmark](../apps/web/tests/README.md#measure-translation-latency) with WebGPU and one WASM thread. Reload between rounds. This run used headless Chrome for Testing 159.0.8154.59 on December 26, 2026. Chrome for Testing could not install the language pack. We downloaded the pinned image and Qwen weights directly with Yomi’s model loader and used **Measure Qwen3 4B**. Each round started with fresh sessions, then processed five warm and five saved pages.

All 55 jobs completed. Saved text, positions, and patch hashes matched their warm results. The first bubble timer ends at delivery. Page timing ends at the final canvas draw, before compositing. These measurements cover the playground. They do not establish a safe concurrency limit for the extension.

[Raw timings and hashes](benchmark.csv) · [Resource investigation](https://github.com/salasebas/yomi/issues/101) · [Page concurrency](https://github.com/salasebas/yomi/issues/102)
