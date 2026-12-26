# Sample pages

Playground samples have their own licenses. The repository GPL does not cover them.

## Manga previews

These JPEGs are cropped screenshots of Japanese previews. The rights belong to the respective creators and publishers. The repository license does not grant rights to reuse these pages.

- [`ja/marineford-color.jpg`](https://booklive.jp/product/index/title_id/176155/vol_no/057) — One Piece · Marineford in color by Eiichiro Oda.
- [`ja/dandadan.jpg`](https://shonenjumpplus.com/episode/3269632237310729754) — Dandadan · Chapter 1 by Yukinobu Tatsu.
- [`ja/golden-wind.jpg`](https://booklive.jp/product/index/title_id/224642/vol_no/001) — JoJo’s Bizarre Adventure · Golden Wind by Hirohiko Araki.
- [`ja/marineford.jpg`](https://booklive.jp/product/index/title_id/185407/vol_no/057) — One Piece · Marineford in black and white by Eiichiro Oda.
- [`ja/death-note.jpg`](https://booklive.jp/product/index/title_id/187101/vol_no/001) — Death Note by Tsugumi Ohba and Takeshi Obata.
- [`ja/dragon-ball.jpg`](https://booklive.jp/product/index/title_id/204701/vol_no/001) — Dragon Ball · Frieza by Akira Toriyama.
- [`ja/witch-hat-atelier.jpg`](https://booklive.jp/product/index/title_id/60005661/vol_no/001) — Witch Hat Atelier by Kamome Shirahama.
- [`ja/solo-leveling.jpg`](https://booklive.jp/product/index/title_id/730112/vol_no/001) — Solo Leveling · Japanese edition by DUBU (REDICE STUDIO) and Chugong.
- [`ja/berserk.jpg`](https://booklive.jp/product/index/title_id/181526/vol_no/001) — Berserk by Kentaro Miura.
- [`ja/one-punch-man.jpg`](https://booklive.jp/product/index/title_id/377003/vol_no/001) — One Punch Man by ONE and Yusuke Murata.

## OpenMantra

`ja/openmantra-*.jpg` and `ja/variant-*.jpg` come from the [OpenMantra dataset](https://github.com/mantra-inc/open-mantra-dataset) by Mantra Inc. and the original authors, under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).

Variants are resized to half (`-half`), recompressed at JPEG quality 12 (`-q12`), upscaled 2× (`-2x`), converted to grayscale with noise and a 0.8° rotation (`-scan`), or three pages stacked into one strip (`-strip`).

OpenMantra also supplies the annotations in `apps/web/src/playground/openmantra-text.json`.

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

`ja/peppercarrot-*.jpg` and `other/peppercarrot-*.jpg` come from [Pepper&Carrot](https://www.peppercarrot.com/) episodes 1 to 4 and [episode 6](https://www.peppercarrot.com/ja/webcomic/ep06_The-Potion-Contest.html), by David Revoy and the Pepper&Carrot translators, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The `-1200`, `-ko` and `-zh` files are the site's 1200 px `low-res` pages and `-2481` is its `hi-res` page, all unchanged. The Chinese pages are the site's Simplified Chinese (`cn`) edition.

## Icon

`other/icon-64.png` was drawn for this playground.
