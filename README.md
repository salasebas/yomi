# Yomi — Manga Translator

Read Japanese manga in English or Spanish on any website. Yomi draws the translation over the original image. Images stay on your device.

Chrome, Gemini Nano, and Qwen3 translate locally. With your own API key, your provider receives dialogue and series context.

[Build the extension](apps/extension/README.md) · [Follow one translation](docs/translation-flow.md) · [Benchmark results](docs/benchmark.md) · [Architecture](docs/architecture.md)

## Development

Install [Bun](https://bun.sh), then run these commands from the repository root.

```sh
bun install
bun run check
bun run lint
bun run test
```

| Directory                              | Purpose                                                            |
| -------------------------------------- | ------------------------------------------------------------------ |
| `apps/extension`                       | Chrome extension with WXT and Svelte                               |
| `apps/web`                             | Astro site, playground, and [benchmarks](apps/web/tests/README.md) |
| `packages/engine`                      | Translation pipeline                                               |
| `packages/reader`                      | Shared reader and job queue                                        |
| `packages/theme`, `packages/svelte-ui` | Tokens and components                                              |

## Website deployments

GitHub Actions deploys the release tag to the `yomi` Worker after uploading the Chrome ZIP. Other merges to `main` only validate the build. DNS and routes stay unchanged.

Set the variable `CLOUDFLARE_ACCOUNT_ID` and the secret `CLOUDFLARE_API_TOKEN` with Worker edit access. Run `bun run --filter @yomi/web build:cloudflare` to reproduce the build. It gzips ONNX binaries at their original URLs to meet the [25 MiB limit](https://developers.cloudflare.com/workers/platform/limits/#static-assets).

## License

[GPL-3.0](LICENSE) · [Third-party licenses](docs/licenses.md)
