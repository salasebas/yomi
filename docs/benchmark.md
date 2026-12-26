# How long does a manga page take?

**MacBook Pro · Apple M5 Pro · 18 CPU cores · 48 GB unified memory**

Qwen3 4B translated Japanese into Spanish on the device. On Tojime 004, the first bubble reached the reader in **3.17 s**. The full page took **15.89 s** with the model loaded and **0.30 s** from storage.

## Time to read

Seconds, median of 3 runs per image. The range covers warm page times. The strip combines three pages.

| Image                | Texts | First bubble | Warm page |  Warm range | Saved page |
| -------------------- | ----: | -----------: | --------: | ----------: | ---------: |
| Tojime 004           |    17 |         3.17 |     15.89 | 14.51–18.80 |       0.30 |
| Tojime 007           |    17 |         4.75 |     12.07 | 11.72–13.27 |       0.27 |
| Balloon Dream 009    |    17 |         4.04 |     16.92 | 16.89–17.99 |       0.30 |
| Tencho Isoro 020     |    13 |         2.91 |     12.90 | 11.99–13.28 |       0.26 |
| Tojime strip 009–011 |    27 |         8.81 |     23.11 | 22.35–25.80 |       1.20 |

A fresh session took 22.76 s for Tojime 004 (range 20.29–24.80 s). Model files were already on disk.

## Where the time went

Tojime 004, median milliseconds. A dash means the step did not run.

| Step                       |    Cold |    Warm | Saved |
| -------------------------- | ------: | ------: | ----: |
| Queue                      |     0.0 |     0.0 |   0.0 |
| Look up text and positions |       — |       — |   8.7 |
| Prepare Qwen               |  3324.2 |    59.5 |     — |
| Open image                 |     8.2 |     7.0 |   8.8 |
| Detect text                |   777.8 |   883.9 |     — |
| Read Japanese              |   938.2 |   981.9 |     — |
| Translate dialogue         | 15539.0 | 13955.8 |     — |
| Restore artwork            |  1266.7 |   659.2 | 253.2 |
| Save result                |     0.7 |     0.9 |     — |
| Decode and draw            |     5.6 |     3.3 |   3.2 |

Translation and restoration overlap. Translation took longer on every warm page. On saved pages, restoring the artwork took longer than retrieving the text. The timers exclude some initialization and encoding work.

<details>
<summary>Machine load and measurement limits</summary>

| Round | Benchmark (s) | Sample window (s) | CPU time (s) | Mean CPU cores | Peak RSS (GiB) | Samples |
| ----- | ------------: | ----------------: | -----------: | -------------: | -------------: | ------: |
| 1     |        106.66 |            107.80 |        75.35 |           0.70 |           4.86 |     398 |
| 2     |        114.00 |            114.91 |        84.24 |           0.73 |           4.10 |     431 |
| 3     |        101.80 |            102.13 |        93.38 |           0.91 |           4.12 |     390 |

The sampler read macOS `ps` counters for the isolated browser and its direct children about four times per second. CPU time divided by elapsed time estimates busy cores. The window includes clicking and polling. Summed resident memory can count shared pages twice. Other workloads were active. GPU memory and utilization were not measured.

</details>

## Reproduce

[Run the benchmark](../apps/web/tests/README.md#measure-translation-latency) with WebGPU and one WASM thread. Reload between rounds. This run used headless Chrome for Testing 159.0.8154.59 on December 26, 2026. Each round started with fresh sessions, then processed five warm and five saved pages.

All 33 jobs completed. Saved text, positions, and patch hashes matched their warm results. The first bubble timer ends at delivery. Page timing ends at the final canvas draw, before compositing. These measurements cover the playground. They do not establish a safe concurrency limit for the extension.

[Raw timings and hashes](benchmark.csv) · [Resource investigation](https://github.com/salasebas/yomi/issues/101) · [Page concurrency](https://github.com/salasebas/yomi/issues/102)
