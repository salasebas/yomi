# Yomi — Manga Translator

A Chrome extension that translates Japanese manga in place on any website. Detection, OCR, text removal and rendering run on your device; images never leave it. Chrome's translator, Gemini Nano and Qwen3 run locally. With your own API key, only dialogue and series context go to the provider you choose.

Status: version 1 in development. See [docs/architecture.md](docs/architecture.md) for how it works and [apps/extension/README.md](apps/extension/README.md) to build and try it.

## Development

Requires [Bun](https://bun.sh).

```sh
bun install
bun run check   # typecheck every package
bun run lint    # oxlint and the design-system rules
bun run test
```

| Path                 | What it is                   |
| -------------------- | ---------------------------- |
| `apps/extension`     | The extension (WXT + Svelte) |
| `apps/web`           | Landing page (Astro)         |
| `packages/engine`    | The translation pipeline     |
| `packages/theme`     | Design tokens                |
| `packages/svelte-ui` | shadcn-svelte components     |

## Website deployments

After GitHub Actions attaches the Chrome ZIP to a GitHub release, it builds the website from the same tag and deploys it to the `yomi` Worker. Other merges to `main` only validate the website build. Set the repository variable `CLOUDFLARE_ACCOUNT_ID` and the Actions secret `CLOUDFLARE_API_TOKEN` with edit access to that Worker. Deployments leave DNS and routes unchanged.

Run `bun run --filter @yomi/web build:cloudflare` to reproduce the build. It compresses the ONNX Runtime binaries to fit [Cloudflare's 25 MiB file limit](https://developers.cloudflare.com/workers/platform/limits/#static-assets). The Worker serves them at their original URLs with gzip encoding.

## License

[GPL-3.0](LICENSE)
