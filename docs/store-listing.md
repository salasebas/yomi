# Chrome Web Store listing

The text and answers to submit for "Yomi — Manga Translator", [published in the Chrome Web Store](https://chromewebstore.google.com/detail/jndkeichgpdcjkbfhcklkgepojmbcjba).

The dashboard is the only place to change the listing text, the images and the privacy answers: the [Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api) only uploads and publishes packages of an existing item. When this file or an image changes, copy the change to the dashboard by hand. [Publish to the Chrome Web Store](../apps/extension/README.md#publish-to-the-chrome-web-store) covers the package.

## Listing

**Name:** Yomi — Manga Translator

**Summary** (132 characters at most):

> Translate Japanese manga in place on any site. Images never leave your device.

**Category:** Productivity → Tools

**Description:**

> Yomi translates Japanese manga into English or Spanish right in your browser. Hover over a page and press Translate to read the dialogue in the original speech bubbles.
>
> Images never leave your device. You don't need a Yomi account.
>
> Turn on "Translate as you scroll" for a site and Yomi translates each page as it comes into view. Press Original to see the Japanese again.
>
> Choose how to translate:
>
> - Chrome's built-in translator downloads one language pack.
> - On supported devices, Gemini Nano uses up to two earlier pages for context.
> - The local model, Qwen3 4B, needs a GPU and a 2.3 GB download.
> - With your own API key, Yomi sends the bubble text and series context to your provider. Images stay on your device.
>
> With Chrome's translator or the local model, use a glossary to keep names consistent. Adjust the font, minimum text size, and outline.
>
> Save a translated page as a PNG or download all the translated images on the page in one ZIP file.
>
> Read a file opens a folder of images, a CBZ or ZIP archive, or a PDF from your computer, as a long strip or one or two pages at a time. Yomi translates the next pages before you reach them and never uploads the file. Pick a page from its picture, and reload without losing your place.
>
> Yomi reads Japanese only.
>
> The manga in the screenshots is original art made with AI for Yomi.

## Privacy practices

**Single purpose:** Translate the text in manga images on web pages and in files the user opens, on the user's device.

**Permission justifications:**

| Permission               | Why Yomi needs it                                                                                                                                                                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host access to all sites | Manga is read on many sites, and their images come from CDNs on other domains. Yomi fetches the image a reader asks to translate, which a page script cannot do across origins. When a reader selects an area, Yomi uses this permission to capture the visible tab and crop the screenshot locally. |
| `storage`                | Saves the reader's settings: target language, translator, translation notes, lettering, the sites to translate as they scroll, how the files page lays out pages, the last page read of each file, and the provider, model and key of the API key translator.                                        |
| `unlimitedStorage`       | Keeps the downloaded models (up to 2.5 GB), saved translations and the copy of an open file from being evicted.                                                                                                                                                                                      |
| `offscreen`              | Runs the models in an offscreen document, because the service worker stops after 30 seconds idle.                                                                                                                                                                                                    |
| `contextMenus`           | Adds Translate image, Show original and the downloads of translated images to the menu that opens when the reader right-clicks an image.                                                                                                                                                             |

**Remote code:** No. Every script and WASM file is in the package, including ONNX Runtime and the WebLLM model library. Only model weights download at runtime, and each is checked against a pinned SHA-256.

**Data usage:** Check **Web history** and **Website content**. History stores the page title, address and time for each saved image translation on this device, or the file's name when the image comes from a file. Selected areas do not appear in History. When the user sets up their own API key, the extension sends the page’s text and series context to the configured provider. No data reaches Yomi's developer. Certify that data is not sold, not used for unrelated purposes, and not used for credit decisions.

**Privacy policy URL:** https://yomi.sebastiansala.dev/privacy, built from `apps/web/src/pages/privacy.astro`. GitHub Actions deploys the website to Cloudflare Workers from the release tag after the Chrome ZIP is available on GitHub.

## Images

Upload these files in this order. The screenshots and promo tile are 24-bit PNGs with no transparency. The icon is a PNG with transparency.

| File                                                        | Size       | Shows                                                            |
| ----------------------------------------------------------- | ---------- | ---------------------------------------------------------------- |
| `apps/extension/public/icon/128.png`                        | 128 × 128  | The store icon.                                                  |
| `apps/extension/store-assets/screenshot-1-translate.png`    | 1280 × 800 | A Japanese page with the **Translate** button under the pointer. |
| `apps/extension/store-assets/screenshot-2-side-by-side.png` | 1280 × 800 | The original page next to the same page translated into English. |
| `apps/extension/store-assets/screenshot-3-settings.png`     | 1280 × 800 | The settings, with the local model downloaded.                   |
| `apps/extension/store-assets/screenshot-4-spanish.png`      | 1280 × 800 | The page translated into Spanish, with the **Original** button.  |
| `apps/extension/store-assets/screenshot-5-lettering.png`    | 1280 × 800 | The lettering settings, with a preview.                          |
| `apps/extension/store-assets/promo-tile-small.png`          | 440 × 280  | The small promo tile.                                            |

The screenshots come from the built extension in Chromium, with Qwen3 4B translating `manga-page.jpg` on the device. That page and the promo tile are original art generated with AI for Yomi. The promo tile is a fixed image. To capture the screenshots again, follow [Capture the store images](../apps/extension/README.md#capture-the-store-images).
