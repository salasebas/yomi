# Yomi — Manga Translator

A Chrome extension that translates Japanese manga in place on any website. Detection, OCR, text removal and rendering run on your device; images never leave it. Translation uses Chrome's built-in translator or a local model you download, which also run on your device.

Status: version 1 in development. See [docs/architecture.md](docs/architecture.md) for how it works and [apps/extension/README.md](apps/extension/README.md) to build and try it.

## Development

Requires [Bun](https://bun.sh).

```sh
bun install
bun run check   # typecheck every package
bun run lint    # oxlint and the design-system rules
bun run test
```

| Path                     | What it is                   |
| ------------------------ | ---------------------------- |
| `apps/extension`         | The extension (WXT + Svelte) |
| `apps/web`               | Landing page (Astro)         |
| `packages/engine`        | The translation pipeline     |
| `packages/theme`         | Design tokens                |
| `packages/svelte-ui`     | shadcn-svelte components     |
| `packages/eslint-plugin` | Design-system lint rules     |

## License

[GPL-3.0](LICENSE)
