# Chrome Web Store listing

The text and answers to submit for "Yomi — Manga Translator". Nothing here is published yet.

## Listing

**Name:** Yomi — Manga Translator

**Summary** (132 characters at most):

> Translate Japanese manga in place on any site. Images never leave your device.

**Category:** Productivity

**Description:**

> Yomi translates Japanese manga where you read it. Hover over a page and press Translate: Yomi finds the speech bubbles, reads the Japanese, removes it and letters the translation over the page. Press Original to see the page as it was.
>
> Everything runs on your device. Yomi reads the page, removes the text and draws the translation in your browser, so images never leave your computer. There is no account and no server.
>
> Choose how to translate:
>
> - Chrome's built-in translator: fast, downloads one language pack.
> - A local model (Qwen3 4B, 2.3 GB) on your GPU: reads the whole page at once and keeps names and tone consistent across a chapter.
>
> For a reader that draws pages on a canvas or blocks the image, choose "Select area" in the popup, or press Alt+Shift+Y, and drag over the page. Yomi translates what the screen shows there.
>
> Turn on "Translate this site as I scroll" for the sites you read, and pages translate as they come into view. Translations are saved, so a page you read again appears at once.
>
> Yomi translates into English and Spanish. It reads Japanese only for now.

## Privacy practices

**Single purpose:** Translate the text in manga images on web pages, on the user's device.

**Permission justifications:**

| Permission               | Why Yomi needs it                                                                                                                                                                                                                                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host access to all sites | Manga is read on many sites, and their images come from CDNs on other domains. Yomi fetches the image a reader asks to translate, which a page script cannot do across origins. When the reader selects an area of the tab, Yomi captures the visible tab with this permission and translates that area on the device. |
| `storage`                | Saves the reader's settings: target language, translator and the sites to translate as they scroll.                                                                                                                                                                                                                    |
| `unlimitedStorage`       | Keeps the downloaded models (up to 2.5 GB) and saved translations from being evicted.                                                                                                                                                                                                                                  |
| `offscreen`              | Runs the models in an offscreen document, because the service worker stops after 30 seconds idle.                                                                                                                                                                                                                      |

**Remote code:** No. Every script and WASM file is in the package, including ONNX Runtime and the WebLLM model library. Only model weights download at runtime, and each is checked against a pinned SHA-256.

**Data usage:** Yomi collects no user data. Check none of the data types. Certify that data is not sold, not used for unrelated purposes, and not used for credit decisions.

**Privacy policy URL:** the website's `/privacy` page, from `apps/web/src/pages/privacy.astro`.

## Assets to prepare

- Icon at 128 × 128 (in `apps/extension/public/icon/128.png`).
- At least one screenshot at 1280 × 800: a page before and after translation, taken on the playground.
- A small promo tile at 440 × 280.
