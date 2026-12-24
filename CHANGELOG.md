# Changelog

## [0.0.3](https://github.com/salasebas/yomi/compare/v0.0.2...v0.0.3) (2026-12-24)


### Bug Fixes

* **extension:** keep showing the Gemini Nano download after a reload ([#98](https://github.com/salasebas/yomi/issues/98)) ([e602f42](https://github.com/salasebas/yomi/commit/e602f424ca7a15d4716dbaae96bd208752f8866a))
* stop area translations from overlapping text and page bars, and simplify the image buttons ([#100](https://github.com/salasebas/yomi/issues/100)) ([00dcc3a](https://github.com/salasebas/yomi/commit/00dcc3aef23223bf9fa53b559abe09275468d580))

## [0.0.2](https://github.com/salasebas/yomi/compare/v0.0.1...v0.0.2) (2026-12-23)


### Features

* clean pages 3 times faster, finish the first translation 25% sooner, and let readers hide the buttons over images ([#68](https://github.com/salasebas/yomi/issues/68)) ([ac156de](https://github.com/salasebas/yomi/commit/ac156de0308512ff374faea17eb8461963da4e9b))
* download translated images at full resolution or as a ZIP ([#88](https://github.com/salasebas/yomi/issues/88)) ([fd6f359](https://github.com/salasebas/yomi/commit/fd6f3591e62fa174b3b9cfe38d91bfd65d807ae2))
* draw each bubble as the local model translates it, the first after 2–3 s instead of 10–14 s ([#76](https://github.com/salasebas/yomi/issues/76)) ([b599c9a](https://github.com/salasebas/yomi/commit/b599c9ab22b48f2722f7807a769f18043906fd68))
* **engine:** clean pages without gray patches or invented faces, 15% faster on WebGPU ([#71](https://github.com/salasebas/yomi/issues/71)) ([f4d8051](https://github.com/salasebas/yomi/commit/f4d8051844da657eecbb8d51cba63ea65152e20f))
* **engine:** halve the clean time of pages with huge text, and free stale local LLM weights ([#77](https://github.com/salasebas/yomi/issues/77)) ([6267ba2](https://github.com/salasebas/yomi/commit/6267ba2d050fb0a364193bfd39ef4cb6c5addc50))
* **extension:** add the Chrome Web Store screenshots and promo tile, captured from the real extension ([#82](https://github.com/salasebas/yomi/issues/82)) ([d75425f](https://github.com/salasebas/yomi/commit/d75425fb4b41e5e80101b03936bfcc4470a6f323))
* **extension:** enable Yomi in incognito and share uBlock Lite across dev profiles ([#93](https://github.com/salasebas/yomi/issues/93)) ([d76109a](https://github.com/salasebas/yomi/commit/d76109a69788fb863e20d6d2b7d8606dd49a0ac7))
* **extension:** keyboard shortcuts, a simpler popup and Settings with a sidebar ([#46](https://github.com/salasebas/yomi/issues/46)) ([948d5a4](https://github.com/salasebas/yomi/commit/948d5a42959024a945efb9b1949b41bb3d7c96e5))
* **extension:** let readers hide Add a term and Download, and publish releases to the Chrome Web Store ([#94](https://github.com/salasebas/yomi/issues/94)) ([ae472f8](https://github.com/salasebas/yomi/commit/ae472f8168cd7db742471eacaf511d22f8df9d1c))
* **extension:** let readers see, delete and auto-delete what Yomi translated ([#75](https://github.com/salasebas/yomi/issues/75)) ([3f7265d](https://github.com/salasebas/yomi/commit/3f7265da9137a45c3f40f26c47147d3a464bd242))
* **extension:** translate from the right-click menu, and keep each translation on its image ([#59](https://github.com/salasebas/yomi/issues/59)) ([496cf41](https://github.com/salasebas/yomi/commit/496cf413acf53273dbcd645db89e820924c38e92))
* give Yomi a cat logo and black-and-white manga in the store listing ([#97](https://github.com/salasebas/yomi/issues/97)) ([6b0e23a](https://github.com/salasebas/yomi/commit/6b0e23a71cf6152fdfd15c503f29d0430be6952f))
* keep translations consistent with a glossary and translation notes ([#50](https://github.com/salasebas/yomi/issues/50)) ([65acb19](https://github.com/salasebas/yomi/commit/65acb19a53a255cff80ffaab512edc2b02e6c208)), closes [#19](https://github.com/salasebas/yomi/issues/19)
* let readers pick the lettering font, capitals, smallest size and outline ([#85](https://github.com/salasebas/yomi/issues/85)) ([4aa2472](https://github.com/salasebas/yomi/commit/4aa2472cc3000caf43229981e1c73cf3bdf55902))
* offer Gemini Nano for on-device manga dialogue ([#87](https://github.com/salasebas/yomi/issues/87)) ([b245fd6](https://github.com/salasebas/yomi/commit/b245fd658be8e4d6980dfe2be4ffff1e3a656cdf))
* translate bubbles only and leave sound effects as drawn ([#83](https://github.com/salasebas/yomi/issues/83)) ([3d3c5ef](https://github.com/salasebas/yomi/commit/3d3c5ef82a0bcf7bec923964627533516507f0a1))
* translate with your own API key, and ask for a translator where Chrome's is missing ([#84](https://github.com/salasebas/yomi/issues/84)) ([c529a93](https://github.com/salasebas/yomi/commit/c529a93beb1e3713219520c68998d6bf093f01c6))


### Bug Fixes

* **engine:** free the 58 MB that replaced model files kept on disk ([#74](https://github.com/salasebas/yomi/issues/74)) ([5222570](https://github.com/salasebas/yomi/commit/52225708846eb08c8a7dbb8647796a864da4d9ee))
* **engine:** let the playground load a newer model library without clearing site data ([#81](https://github.com/salasebas/yomi/issues/81)) ([f6e1982](https://github.com/salasebas/yomi/commit/f6e19824f293aad2269cfb7739d3da65e65e2da1))
* **engine:** stop the first Qwen3 4B translation from freezing the screen for up to a second ([#78](https://github.com/salasebas/yomi/issues/78)) ([c5ca26d](https://github.com/salasebas/yomi/commit/c5ca26db9782ca2a282a492cb283e3ef57e9fc04))
* **engine:** translate a text the detector reports twice only once ([#70](https://github.com/salasebas/yomi/issues/70)) ([e192bf8](https://github.com/salasebas/yomi/commit/e192bf8171762f53320e20dfcfb67f89d6e928af))
* **reader:** translate the visible manga page before pages left behind ([#92](https://github.com/salasebas/yomi/issues/92)) ([d2a5616](https://github.com/salasebas/yomi/commit/d2a5616e463f18d56805182d9d33b1029eb4b1dd))

## 0.0.1 (2026-12-07)


### Features

* **web:** share the header and footer across pages and link privacy only from the footer ([#54](https://github.com/salasebas/yomi/issues/54)) ([c3d0018](https://github.com/salasebas/yomi/commit/c3d00183fd54de37cb0ffb8d9a272c2a65644e8d))
