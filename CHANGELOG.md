# Changelog

## [0.0.2](https://github.com/salasebas/yomi/compare/v0.0.1...v0.0.2) (2026-12-10)


### Features

* clean pages 3 times faster, finish the first translation 25% sooner, and let readers hide the buttons over images ([#68](https://github.com/salasebas/yomi/issues/68)) ([ac156de](https://github.com/salasebas/yomi/commit/ac156de0308512ff374faea17eb8461963da4e9b))
* draw each bubble as the local model translates it, the first after 2–3 s instead of 10–14 s ([#76](https://github.com/salasebas/yomi/issues/76)) ([b599c9a](https://github.com/salasebas/yomi/commit/b599c9ab22b48f2722f7807a769f18043906fd68))
* **engine:** clean pages without gray patches or invented faces, 15% faster on WebGPU ([#71](https://github.com/salasebas/yomi/issues/71)) ([f4d8051](https://github.com/salasebas/yomi/commit/f4d8051844da657eecbb8d51cba63ea65152e20f))
* **engine:** halve the clean time of pages with huge text, and free stale local LLM weights ([#77](https://github.com/salasebas/yomi/issues/77)) ([6267ba2](https://github.com/salasebas/yomi/commit/6267ba2d050fb0a364193bfd39ef4cb6c5addc50))
* **extension:** translate from the right-click menu, and keep each translation on its image ([#59](https://github.com/salasebas/yomi/issues/59)) ([496cf41](https://github.com/salasebas/yomi/commit/496cf413acf53273dbcd645db89e820924c38e92))


### Bug Fixes

* **engine:** free the 58 MB that replaced model files kept on disk ([#74](https://github.com/salasebas/yomi/issues/74)) ([5222570](https://github.com/salasebas/yomi/commit/52225708846eb08c8a7dbb8647796a864da4d9ee))
* **engine:** stop the first Qwen3 4B translation from freezing the screen for up to a second ([#78](https://github.com/salasebas/yomi/issues/78)) ([c5ca26d](https://github.com/salasebas/yomi/commit/c5ca26db9782ca2a282a492cb283e3ef57e9fc04))
* **engine:** translate a text the detector reports twice only once ([#70](https://github.com/salasebas/yomi/issues/70)) ([e192bf8](https://github.com/salasebas/yomi/commit/e192bf8171762f53320e20dfcfb67f89d6e928af))

## 0.0.1 (2026-12-07)


### Features

* **web:** share the header and footer across pages and link privacy only from the footer ([#54](https://github.com/salasebas/yomi/issues/54)) ([c3d0018](https://github.com/salasebas/yomi/commit/c3d00183fd54de37cb0ffb8d9a272c2a65644e8d))
