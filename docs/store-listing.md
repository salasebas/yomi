# Chrome Web Store listing

Edit the [published listing](https://chromewebstore.google.com/detail/jndkeichgpdcjkbfhcklkgepojmbcjba), images, and privacy answers in the dashboard. The [API](https://developer.chrome.com/docs/webstore/using-api) handles [package releases](../apps/extension/README.md#publish-to-the-chrome-web-store) only.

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
> Yomi reads Japanese only.
>
> The manga in the screenshots is original art made with AI for Yomi.

## Privacy practices

**Single purpose:** Translate the text in manga images on web pages, on the user's device.

**Permission justifications:**

| Permission               | Why Yomi needs it                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| Host access to all sites | Fetch requested images across sites and CDNs. Capture the visible tab for local area selection.   |
| `storage`                | Remember languages, translator, notes, lettering, automatic sites, and provider credentials.      |
| `unlimitedStorage`       | Keeps the downloaded models (up to 2.5 GB) and saved translations from being evicted.             |
| `offscreen`              | Runs the models in an offscreen document, because the service worker stops after 30 seconds idle. |
| `contextMenus`           | Offer translation, original view, and downloads on right-click.                                   |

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

[Capture the screenshots](../apps/extension/README.md#capture-the-store-images) in Chromium with Qwen3 4B. The source manga and fixed promo tile use original AI-generated artwork for Yomi.
