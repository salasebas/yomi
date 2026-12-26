# Changelog

## [0.0.2](https://github.com/salasebas/yomi/compare/v0.0.1...v0.0.2) (2026-12-23)

### Features

* Clean pages 3× faster, finish the first translation 25% sooner, and hide image controls ([#68](https://github.com/salasebas/yomi/issues/68)) ([ac156de](https://github.com/salasebas/yomi/commit/ac156de0308512ff374faea17eb8461963da4e9b))
* Save full-resolution PNGs or a ZIP ([#88](https://github.com/salasebas/yomi/issues/88)) ([fd6f359](https://github.com/salasebas/yomi/commit/fd6f3591e62fa174b3b9cfe38d91bfd65d807ae2))
* Show the first local translation in 2–3 seconds instead of 10–14 ([#76](https://github.com/salasebas/yomi/issues/76)) ([b599c9a](https://github.com/salasebas/yomi/commit/b599c9ab22b48f2722f7807a769f18043906fd68))
* Remove gray patches and invented faces, with 15% faster WebGPU cleanup ([#71](https://github.com/salasebas/yomi/issues/71)) ([f4d8051](https://github.com/salasebas/yomi/commit/f4d8051844da657eecbb8d51cba63ea65152e20f))
* Halve cleanup time for large text and remove stale LLM weights ([#77](https://github.com/salasebas/yomi/issues/77)) ([6267ba2](https://github.com/salasebas/yomi/commit/6267ba2d050fb0a364193bfd39ef4cb6c5addc50))
* Capture store screenshots from the extension ([#82](https://github.com/salasebas/yomi/issues/82)) ([d75425f](https://github.com/salasebas/yomi/commit/d75425fb4b41e5e80101b03936bfcc4470a6f323))
* Enable incognito and share uBlock Lite across development profiles ([#93](https://github.com/salasebas/yomi/issues/93)) ([d76109a](https://github.com/salasebas/yomi/commit/d76109a69788fb863e20d6d2b7d8606dd49a0ac7))
* Add shortcuts, a simpler popup, and Settings navigation ([#46](https://github.com/salasebas/yomi/issues/46)) ([948d5a4](https://github.com/salasebas/yomi/commit/948d5a42959024a945efb9b1949b41bb3d7c96e5))
* Hide term and download actions and publish releases to the Chrome Web Store ([#94](https://github.com/salasebas/yomi/issues/94)) ([ae472f8](https://github.com/salasebas/yomi/commit/ae472f8168cd7db742471eacaf511d22f8df9d1c))
* View, delete, or expire saved translations ([#75](https://github.com/salasebas/yomi/issues/75)) ([3f7265d](https://github.com/salasebas/yomi/commit/3f7265da9137a45c3f40f26c47147d3a464bd242))
* Translate on right-click and keep overlays aligned ([#59](https://github.com/salasebas/yomi/issues/59)) ([496cf41](https://github.com/salasebas/yomi/commit/496cf413acf53273dbcd645db89e820924c38e92))
* Add the cat logo and monochrome store artwork ([#97](https://github.com/salasebas/yomi/issues/97)) ([6b0e23a](https://github.com/salasebas/yomi/commit/6b0e23a71cf6152fdfd15c503f29d0430be6952f))
* Keep translations consistent with a glossary and notes ([#50](https://github.com/salasebas/yomi/issues/50)) ([65acb19](https://github.com/salasebas/yomi/commit/65acb19a53a255cff80ffaab512edc2b02e6c208)), closes [#19](https://github.com/salasebas/yomi/issues/19)
* Choose the font, capitals, minimum size, and outline ([#85](https://github.com/salasebas/yomi/issues/85)) ([4aa2472](https://github.com/salasebas/yomi/commit/4aa2472cc3000caf43229981e1c73cf3bdf55902))
* Translate locally with Gemini Nano ([#87](https://github.com/salasebas/yomi/issues/87)) ([b245fd6](https://github.com/salasebas/yomi/commit/b245fd658be8e4d6980dfe2be4ffff1e3a656cdf))
* Translate only speech bubbles ([#83](https://github.com/salasebas/yomi/issues/83)) ([3d3c5ef](https://github.com/salasebas/yomi/commit/3d3c5ef82a0bcf7bec923964627533516507f0a1))
* Support API keys and translator selection when Chrome is unavailable ([#84](https://github.com/salasebas/yomi/issues/84)) ([c529a93](https://github.com/salasebas/yomi/commit/c529a93beb1e3713219520c68998d6bf093f01c6))

### Bug Fixes

* Reclaim 58 MB from replaced models ([#74](https://github.com/salasebas/yomi/issues/74)) ([5222570](https://github.com/salasebas/yomi/commit/52225708846eb08c8a7dbb8647796a864da4d9ee))
* Refresh playground model libraries without clearing site data ([#81](https://github.com/salasebas/yomi/issues/81)) ([f6e1982](https://github.com/salasebas/yomi/commit/f6e19824f293aad2269cfb7739d3da65e65e2da1))
* Prevent a one-second freeze on the first Qwen3 translation ([#78](https://github.com/salasebas/yomi/issues/78)) ([c5ca26d](https://github.com/salasebas/yomi/commit/c5ca26db9782ca2a282a492cb283e3ef57e9fc04))
* Translate duplicate detections once ([#70](https://github.com/salasebas/yomi/issues/70)) ([e192bf8](https://github.com/salasebas/yomi/commit/e192bf8171762f53320e20dfcfb67f89d6e928af))
* Prioritize visible pages ([#92](https://github.com/salasebas/yomi/issues/92)) ([d2a5616](https://github.com/salasebas/yomi/commit/d2a5616e463f18d56805182d9d33b1029eb4b1dd))

## 0.0.1 (2026-12-07)

### Features

* Share the site header and footer and move the privacy link to the footer ([#54](https://github.com/salasebas/yomi/issues/54)) ([c3d0018](https://github.com/salasebas/yomi/commit/c3d00183fd54de37cb0ffb8d9a272c2a65644e8d))
