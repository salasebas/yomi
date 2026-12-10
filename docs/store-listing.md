# Chrome Web Store listing

The text and answers to submit for "Yomi — Manga Translator". Nothing here is published yet.

## Listing

**Name:** Yomi — Manga Translator

**Summary** (132 characters at most):

> Translate Japanese manga in place on any site. Images never leave your device.

**Category:** Productivity → Tools

**Description:**

> Yomi translates Japanese manga where you read it. Hover over a page and press Translate, or right-click it and pick Translate image: Yomi finds the speech bubbles, reads the Japanese, removes it and letters the translation over the page. Press Original to see the page as it was.
>
> Yomi reads the page, removes the text and draws the translation in your browser, so images never leave your computer. There is no account and no server.
>
> Choose how to translate:
>
> - Chrome's built-in translator: fast, downloads one language pack.
> - A local model (Qwen3 4B, 2.3 GB) on your GPU: reads the whole page at once and keeps names and tone consistent across a chapter.
> - Your own API key for Gemini, OpenAI or OpenRouter, or a model in Ollama or LM Studio: reads the whole page like the local model. Only the text of the bubbles goes to the provider you choose, never the images.
>
> Turn on "Translate this site as I scroll" for the sites you read, and pages translate as they come into view. Translations are saved, so a page you read again appears at once.
>
> Yomi translates into English and Spanish. It reads Japanese only for now.
>
> The example page in the screenshots is Tojime no Siora, page 4, from the OpenMantra dataset by Mantra Inc. and the original authors, under CC BY-NC 4.0.

## Privacy practices

**Single purpose:** Translate the text in manga images on web pages, on the user's device.

**Permission justifications:**

| Permission               | Why Yomi needs it                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host access to all sites | Manga is read on many sites, and their images come from CDNs on other domains. Yomi fetches the image a reader asks to translate, which a page script cannot do across origins. |
| `storage`                | Saves the reader's settings: target language, translator, the sites to translate as they scroll, and the provider, model and key of the API key translator.                     |
| `unlimitedStorage`       | Keeps the downloaded models (up to 2.5 GB) and saved translations from being evicted.                                                                                           |
| `offscreen`              | Runs the models in an offscreen document, because the service worker stops after 30 seconds idle.                                                                               |
| `contextMenus`           | Adds Translate image and Show original to the menu that opens when the reader right-clicks an image.                                                                            |

**Remote code:** No. Every script and WASM file is in the package, including ONNX Runtime and the WebLLM model library. Only model weights download at runtime, and each is checked against a pinned SHA-256.

**Data usage:** Check **Website content** only: when the user sets up their own API key, the extension sends the text of the bubbles they translate to the provider they configured. No data reaches Yomi's developer. Certify that data is not sold, not used for unrelated purposes, and not used for credit decisions.

**Privacy policy URL:** https://yomi.sebastiansala.dev/privacy, built from `apps/web/src/pages/privacy.astro`.

## Assets to prepare

- Icon at 128 × 128 (in `apps/extension/public/icon/128.png`).
- At least one screenshot at 1280 × 800: a page before and after translation, taken from the landing page's demo.
- A small promo tile at 440 × 280.
