# Chrome Web Store listing

The text and answers to submit for "Yomi — Manga Translator", [published in the Chrome Web Store](https://chromewebstore.google.com/detail/jndkeichgpdcjkbfhcklkgepojmbcjba).

The dashboard is the only place to change the listing text, the images and the privacy answers: the [Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api) only uploads and publishes packages of an existing item. When this file or an image changes, copy the change to the dashboard by hand. [Publish to the Chrome Web Store](../apps/extension/README.md#publish-to-the-chrome-web-store) covers the package.

## Listing

**Name:** Yomi — Manga Translator

**Summary** (132 characters at most):

> Translate Japanese manga in place on any site. Images never leave your device.

**Category:** Productivity → Tools

**Description:**

> Yomi translates Japanese manga where you read it. Hover over a page and press Translate, or right-click it and pick Translate image: Yomi finds the speech bubbles, reads the Japanese, removes it and letters the translation over the page. Press Original to see the page as it was, hold Shift to peek at it, or download it with the translation drawn in, one PNG or a ZIP of all translated images on the page.
>
> Or use the keyboard: Alt+Shift+M translates the image under the pointer, and Alt+Shift+O switches between the originals and the translations.
>
> Yomi reads the page, removes the text and draws the translation in your browser, so images never leave your computer. There is no account and no server.
>
> Choose how to translate:
>
> - Chrome's built-in translator: fast, downloads one language pack.
> - Gemini Nano on supported devices reads the text of a page with up to two earlier pages. Chrome manages the model download.
> - A local model (Qwen3 4B, 2.3 GB) on your GPU: reads the whole page at once and keeps names and tone consistent across a chapter.
> - Your own API key for Gemini, OpenAI or OpenRouter, or a model in Ollama or LM Studio: reads the whole page like the local model. Your provider receives the page’s text and series context. Images stay on your device.
>
> For a reader that draws pages on a canvas or blocks the image, choose "Select area" in the popup, or press Alt+Shift+Y, and drag over the page. Yomi translates the selected text. The screenshot stays on your device.
>
> Keep names consistent with your own glossary, which Chrome's translator and the local model follow. Tell the local model whether to keep honorifics and which tone to use.
>
> Choose how translations are lettered: three fonts, capital letters, the smallest text size and the outline.
>
> Turn on "Translate as you scroll" in the popup for the sites you read, and pages translate as they come into view. For a site you visit once, press "Translate this page" instead. Image translations are saved, so a page you read again appears at once.
>
> Yomi's settings list the pages you translated, with links back to them, and delete one page or all of them. Translations can also delete themselves after a day, a week or a month. Pages in incognito windows are not saved.
>
> Yomi translates into English and Spanish. It reads Japanese only for now.
>
> The screenshots and promo tile use Pepper&Carrot, episode 1, page 2, by David Revoy. Japanese translation by guruguru, with help from Hồ Nhựt Châu. Yomi translated the dialogue into English and Spanish. The promo tile crops the English result. The lettering preview is the first panel of the same episode, with its text removed by Yomi.
>
> Source and full credits https://www.peppercarrot.com/ja/webcomic-sources/ep01_Potion-of-Flight__files.html
>
> CC BY 4.0 https://creativecommons.org/licenses/by/4.0/

## Privacy practices

**Single purpose:** Translate the text in manga images on web pages, on the user's device.

**Permission justifications:**

| Permission               | Why Yomi needs it                                                                                                                                                                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host access to all sites | Manga is read on many sites, and their images come from CDNs on other domains. Yomi fetches the image a reader asks to translate, which a page script cannot do across origins. When a reader selects an area, Yomi uses this permission to capture the visible tab and crop the screenshot locally. |
| `storage`                | Saves the reader's settings: target language, translator, translation notes, lettering, the sites to translate as they scroll, and the provider, model and key of the API key translator.                                                                                                            |
| `unlimitedStorage`       | Keeps the downloaded models (up to 2.5 GB) and saved translations from being evicted.                                                                                                                                                                                                                |
| `offscreen`              | Runs the models in an offscreen document, because the service worker stops after 30 seconds idle.                                                                                                                                                                                                    |
| `contextMenus`           | Adds Translate image, Show original and the downloads of translated images to the menu that opens when the reader right-clicks an image.                                                                                                                                                             |

**Remote code:** No. Every script and WASM file is in the package, including ONNX Runtime and the WebLLM model library. Only model weights download at runtime, and each is checked against a pinned SHA-256.

**Data usage:** Check **Web history** and **Website content**. History stores the page title, address and time for each saved image translation on this device. Selected areas do not appear in History. When the user sets up their own API key, the extension sends the page’s text and series context to the configured provider. No data reaches Yomi's developer. Certify that data is not sold, not used for unrelated purposes, and not used for credit decisions.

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

The screenshots come from the built extension in Chromium, with Qwen3 4B translating on the device. The promo tile uses a crop of the captured English page. The website serves the tile layout only in development. To capture the images again, follow [Capture the store images](../apps/extension/README.md#capture-the-store-images).
