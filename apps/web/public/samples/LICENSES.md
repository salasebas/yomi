# Sample pages

These pages exist to test Yomi on the playground (`/playground`). They are not covered by the repository's GPL license.

## OpenMantra

`ja/openmantra-*.jpg` and `ja/variant-*.jpg` come from the [OpenMantra dataset](https://github.com/mantra-inc/open-mantra-dataset) by Mantra Inc. and the original authors, under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The `variant-*` files are changed: resized to half (`-half`), recompressed at JPEG quality 12 (`-q12`), upscaled 2× (`-2x`), converted to grayscale with noise and a 0.8° rotation (`-scan`), or three pages stacked into one strip (`-strip`).

The reference text in `apps/web/src/playground/openmantra-text.json` is the dataset's own annotation for these pages.

## Personal Information Protection Commission manga

`ja/ppc-literacy01.jpg` to `ja/ppc-literacy05.jpg` come from the manga series [マンガで学ぶ個人情報保護法](https://www.ppc.go.jp/news/anime_personalinfo/top) by the Personal Information Protection Commission of Japan (個人情報保護委員会). The commission's [terms of use](https://www.ppc.go.jp/notice/kiyaku/) put its content under the [Public Data License 1.0](https://www.digital.go.jp/resources/open_data/public_data_license_v1.0), which is compatible with CC BY 4.0, and the [e-Gov data catalog](https://data.e-gov.go.jp/data/dataset/ppc_20220509_0032) lists each file as CC BY.

出典：個人情報保護委員会ウェブサイト。Each page is rasterized at 150 dpi from its PDF and cropped to the comic, which leaves out the commission's logo, the quiz and the footnote (加工して作成):

| File                 | Source page                                                                        | PDF                                                                          |
| -------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `ppc-literacy01.jpg` | [アプリダウンロード](https://www.ppc.go.jp/news/anime_personalinfo_literacy01/)    | [comic_literacy01.pdf](https://www.ppc.go.jp/files/pdf/comic_literacy01.pdf) |
| `ppc-literacy02.jpg` | [SNSへの投稿](https://www.ppc.go.jp/news/anime_personalinfo_literacy02/)           | [comic_literacy02.pdf](https://www.ppc.go.jp/files/pdf/comic_literacy02.pdf) |
| `ppc-literacy03.jpg` | [SMS・ダイレクトメール](https://www.ppc.go.jp/news/anime_personalinfo_literacy03/) | [comic_literacy03.pdf](https://www.ppc.go.jp/files/pdf/comic_literacy03.pdf) |
| `ppc-literacy04.jpg` | [オンラインゲーム](https://www.ppc.go.jp/news/anime_personalinfo_literacy04/)      | [comic_literacy04.pdf](https://www.ppc.go.jp/files/pdf/comic_literacy04.pdf) |
| `ppc-literacy05.jpg` | [位置情報アプリ](https://www.ppc.go.jp/news/anime_personalinfo_literacy05/)        | [comic_literacy05.pdf](https://www.ppc.go.jp/files/pdf/comic_literacy05.pdf) |

## Pepper&Carrot

`ja/peppercarrot-*.jpg` and `other/peppercarrot-*.jpg` come from [Pepper&Carrot](https://www.peppercarrot.com/) episodes 1 to 4, by David Revoy and the Pepper&Carrot translators, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The `-1200`, `-ko` and `-zh` files are the site's 1200 px `low-res` pages and `-2481` is its `hi-res` page, all unchanged. The Korean pages are the site's `kr` edition, and the Chinese pages are its Simplified Chinese (`cn`) edition. The reference text of the Korean and Chinese pages comes from each page's SVG source in [Pepper&Carrot's webcomics repository](https://framagit.org/peppercarrot/webcomics).

## Icon

`other/icon-64.png` was drawn for this playground.
