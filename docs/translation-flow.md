# What happens when you click Translate

Choose the language and translator, then click **Translate**. Yomi reads and cleans the image on your device.

```mermaid
flowchart TD
    click([Translate]) --> queue[Queue one image at a time]
    queue --> saved{Saved translation?}
    saved -->|No| setup[Prepare the translator and open the image]
    setup --> read[Find text and read it with OCR]
    read --> words[Translate the text]
    read --> art[Remove the Japanese lettering]
    saved -->|Yes| reuse[Reuse saved text and positions]
    reuse -->|Open image| art
    reuse --> draw
    words --> draw([Draw the translation over the clean background])
    art --> draw
    classDef action fill:#173D39,color:#FFFFFF,stroke:#173D39
    classDef textStep fill:#E0F3EC,color:#123F34,stroke:#47957E
    classDef imageStep fill:#FCEBD7,color:#603719,stroke:#C38748
    class click,draw action
    class words,reuse textStep
    class art imageStep
```

**Waiting** means another image is running. The [queue](architecture.md#page-scheduling) gives visible pages priority and keeps the dialogue in order.

**Retranslate** skips saved results. Use it after switching translators.

## How each translator handles 12 texts

| Translator   | Typical requests              | What appears                |
| ------------ | ----------------------------- | --------------------------- |
| Chrome       | 12 local calls, one at a time | First region, then the page |
| Gemini Nano  | 1 local prompt                | Whole page                  |
| Qwen3        | 1 prompt on your GPU          | Bubble by bubble            |
| Your API key | 1 prompt to your provider     | Bubble by bubble            |

Only the [API translator](architecture.md#the-translators) sends dialogue and series context to your provider. The image stays on your device.

## What makes you wait?

Translation and cleanup run together. If translation takes 5 seconds and cleanup takes 2, you wait about 5 seconds for both. On a long strip, Yomi cleans the first region before processing distant parts of the image. A saved translation still needs cleanup.

[MacBook Pro results](benchmark.md) · [Time each step in the extension](../apps/extension/README.md#measure-translation-latency) · [Measure the queue](../apps/web/tests/README.md#measure-page-scheduling)
