# When Chrome shows the first bubble

On the 27-region Tojime strip, readers could start reading Spanish about 0.7 seconds earlier. The full page still took about two seconds. On the two-region page, the preview led the final draw by at most 3 ms.

For [#103](https://github.com/salasebas/yomi/issues/103), keep one preview. Chrome finishes its [sequential translations](https://developer.chrome.com/docs/ai/translator-api#sequential_translations) and Yomi restores glossary terms before sending the first region. The reader draws it once the background is clean. On long strips, cleanup now runs the mask model only on tiles that touch the current strokes, including overlaps. Saved pages and other translators share that work.

## Click to canvas

Headless Chrome 159.0.8154.113, Apple M5 Pro, WebGPU, installed Japanese to English and Spanish packs. We adapted the [extension benchmark](../apps/extension/tests/benchmark/reader.ts) with local images, one job at a time. Each comparison rotated the order of four variants over five warm rounds after a warmup. Fresh runs cleared saved pages. Times include message delivery, PNG decoding, and drawing. The timer stops at the canvas update, before browser compositing. We measured the alternatives on `6485b9b` and verified the reader again after `b170c1d`.

Medians in milliseconds with minimum and maximum. The baseline waited for the whole page. Peak RSS sums Chrome processes sampled every 250 ms, so it can double-count shared memory and miss short peaks.

| Page and target            |         Baseline |     First region |       Final page | Peak MiB before | Peak MiB after |
| -------------------------- | ---------------: | ---------------: | ---------------: | --------------: | -------------: |
| Witch Hat Atelier, English |    361 (358–378) |    372 (350–388) |    372 (350–388) |            3821 |           3869 |
| Witch Hat Atelier, Spanish |    359 (352–380) |    361 (357–385) |    361 (357–388) |            3937 |           3964 |
| Balloon Dream 009, English |    786 (756–795) |    711 (695–719) |    781 (761–787) |            3860 |           3916 |
| Balloon Dream 009, Spanish |    793 (766–800) |    715 (693–773) |    781 (755–790) |            3955 |           3947 |
| Tojime 009–011, English    | 1959 (1956–2015) | 1223 (1202–1266) | 2035 (1980–2038) |            3685 |           3736 |
| Tojime 009–011, Spanish    | 1971 (1958–1991) | 1276 (1241–1374) | 1977 (1957–2039) |            3726 |           3691 |

The first comparison on all three pages kept the full mask and tested waiting, one preview, every region after translation, and every region as Chrome answered. The Spanish strip reached its first draw in 2024, 1757, 1718, and 1731 ms respectively. The strip rows above use a second comparison against the full-page baseline with on-demand tiles for all three previews.

For the Spanish strip with on-demand tiles, sending each answer as Chrome returned it took 1181 ms (1170–1303) to first draw. It sent 173,084 extra bytes across 27 bubble messages and spent 37 ms drawing 25 times. One preview sent 4,198 bytes and spent 5.5 ms drawing twice. Bytes count [serialized](https://developer.chrome.com/docs/extensions/develop/concepts/messaging#serialization) bubble payloads, excluding the envelope and final page. The preview reuses the existing bubble message and needs no extra translation requests. English full-page time rose by 76 ms at the median. The ranges overlap, so a small slowdown remains possible.

[PDF.js](https://github.com/mozilla/pdf.js/blob/901028623eabe97a7bd611627200d4a3659de4aa/src/display/api.js#L3594-L3648) resumes an ordered list of drawing operations. Appending patches that way could erase earlier lettering where regions overlap. [Konva](https://github.com/konvajs/konva/blob/2e31c02b71ee76f034e808897e91cc85721aeaad/src/Layer.ts#L269-L289) groups redraws by frame. That still leaves the cost of sending each patch. Yomi redraws the complete overlay over the preview.

All 160 measured jobs matched the sequential result for source, positions, translations, PNG patches, and final canvas pixels. Each preview matched its final region by index. No calls failed, fell back, or needed a glossary retry. We then checked 36 fresh and 36 saved pages against the baseline. Removing the strip during its preview cleared the drawing. The replacement page matched its own baseline.

With WebGPU disabled, a single WASM check of the Spanish strip produced the same text, patches, and pixels on reopening. The first draw led the final page by only 13 ms on the fresh run and 16 ms on reopening. The WebGPU speedup may not carry over to WASM.

## Where the time went

Baseline medians in milliseconds. OCR excludes detection. Translation and cleanup overlap. Each call covers one text, including any time the offscreen document was busy before it could handle the reply.

| Page and target            | OCR | Cleanup | Translation | Per text (range) |
| -------------------------- | --: | ------: | ----------: | ---------------: |
| Witch Hat Atelier, English |  54 |     115 |          20 |    4.0 (2.3–6.7) |
| Witch Hat Atelier, Spanish |  54 |     115 |          26 |   6.1 (3.8–12.2) |
| Balloon Dream 009, English | 381 |     191 |          53 |    2.4 (0.2–6.5) |
| Balloon Dream 009, Spanish | 382 |     191 |         148 |   4.8 (1.3–60.3) |
| Tojime 009–011, English    | 548 |     882 |          95 |   2.3 (1.3–25.8) |
| Tojime 009–011, Spanish    | 546 |     877 |         176 |   4.6 (2.0–28.7) |

Five separate session creations with installed packs took 59 ms (56–64) for English and 87 ms (85–89) for Spanish. In a fault test we removed markers from replies 1 and 4 of four. Yomi retried only those two texts and restored their positions. The two extra calls together took 6.4 ms (5.9–6.8) and 12.5 ms (12.2–13.7), respectively.

## What changes the dialogue?

Keep the current joining, punctuation, and glossary rules for [#122](https://github.com/salasebas/yomi/issues/122). We reused the [blind review](benchmark.md#dialogue-meaning-and-tone) and its [Japanese transcripts](../apps/web/src/playground/openmantra-text.json). The baseline reproduced all 174 Chrome answers. We checked changed lines against the scenes and prior findings. This was a targeted comparison without a new blind panel.

Each pass used 43 fixed texts and 44 OCR regions per language, including the crop. The five variants returned one nonempty answer per region in all 4,350 translations over five rounds. Only Chrome translated. The table shows milliseconds per 87 texts, with setup excluded and variant order reversed on alternate passes.

| Input                           |       English |       Spanish |
| ------------------------------- | ------------: | ------------: |
| Current                         | 219 (214–222) | 407 (392–437) |
| Full-width ! and ?              | 223 (222–233) | 431 (417–461) |
| Replace three dots with …       | 208 (208–215) | 406 (399–422) |
| Add 。 after a letter or number | 222 (220–230) | 430 (422–438) |
| Protect 相川 and お姉ちゃん     | 214 (207–225) | 419 (408–424) |

- **Meaning.** In Boureisougi 017, お姉ちゃんが全部払うって聞かなくて means the sister insisted on paying. Chrome wrote "I didn't hear that my sister was paying for everything." None of the variants recovered the insistence. Replacing dots also turned a Spanish tuition line into English.
- **Line breaks.** We marked column boundaries in 12 OCR regions. We tried no separator, a space, a newline, and a Japanese comma. Spaces and newlines made photos available online into photos falling on the Internet in Balloon Dream 009. OCR already removes whitespace, so this probe used manually marked columns.
- **Names and tone.** In Balloon Dream 008, "Aikawa-san, please inflate a lot!" became "Please inflate a lot of Aikawa!" with the glossary. Both `{1}` and `[1]` survived all [28 name checks](../apps/web/tests/glossary-placeholders.ts) in each language. Both lost the request's meaning. Among 15 additional formats on 11 lines with さん, `<1>` fixed the request but introduced "Mr. Lene" and "Sr. Lene". Marker survival alone cannot prove that Chrome kept the speaker's intent.
